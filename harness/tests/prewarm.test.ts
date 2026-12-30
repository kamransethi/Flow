/** @jest-environment node */
/**
 * Prewarm: refuses dirty/busy/feature-branch checkouts, fast-forwards develop
 * to origin/develop, and installs dependencies only when the lockfile hash
 * changes.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const lib = createRequire(__filename)(
  path.join(REPO, "harness/lib/prewarm.js"),
) as {
  prewarm(
    worktree: string,
    opts?: {
      base?: string;
      runNpm?: (args: string[], opts: { cwd: string }) => number;
      isAlive?: (pid: number) => boolean;
    },
  ): Promise<{
    ok: boolean;
    refused?: boolean;
    reason?: string;
    action?: string;
    installed?: boolean;
    dirty?: string[];
  }>;
  lockfileHash(worktree: string): string | null;
  readState(worktree: string): { lockfileHash?: string };
};

const ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.test",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.test",
};

let root: string;
let remote: string;
let work: string;

function write(dir: string, rel: string, content: string): void {
  const full = path.join(dir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

function git(cwd: string, args: string[]): string {
  const result = spawnSync("git", args, { cwd, encoding: "utf8", env: ENV });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")}: ${result.stderr}`);
  }
  return result.stdout.trim();
}

function stubNpm() {
  const calls: Array<{ args: string[]; cwd: string }> = [];
  const runNpm = (args: string[], opts: { cwd: string }): number => {
    calls.push({ args, cwd: opts.cwd });
    return 0;
  };
  return { calls, runNpm };
}

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "prewarm-")));
  remote = path.join(root, "remote.git");
  work = path.join(root, "work");
  git(root, ["init", "--bare", "-q", "-b", "develop", remote]);
  fs.mkdirSync(work);
  git(work, ["init", "-q", "-b", "develop"]);
  git(work, ["config", "user.email", "t@example.test"]);
  git(work, ["config", "user.name", "t"]);
  write(work, ".gitignore", "node_modules/\n");
  write(work, "package-lock.json", '{"lockfileVersion":3,"v":1}\n');
  git(work, ["add", "."]);
  git(work, ["commit", "-q", "-m", "init"]);
  git(work, ["remote", "add", "origin", remote]);
  git(work, ["push", "-q", "-u", "origin", "develop"]);
  fs.mkdirSync(path.join(work, "node_modules"));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe("prewarm", () => {
  it("refuses a dirty tree without fetching or installing", async () => {
    write(work, "dirty.txt", "do not touch\n");
    const npm = stubNpm();
    const result = await lib.prewarm(work, { runNpm: npm.runNpm });
    expect(result).toMatchObject({
      ok: false,
      refused: true,
      reason: "working tree is dirty",
    });
    expect(result.dirty?.join("\n")).toContain("dirty.txt");
    expect(npm.calls).toHaveLength(0);
    expect(fs.existsSync(path.join(work, "dirty.txt"))).toBe(true);
  });

  it("refuses when the lifecycle queue is busy or the branch is not develop", async () => {
    const ownerDir = path.join(
      work,
      ".git",
      "flow-lifecycle-queue",
      "v1",
      "owner.lock",
    );
    fs.mkdirSync(ownerDir, { recursive: true });
    fs.writeFileSync(
      path.join(ownerDir, "owner.json"),
      JSON.stringify({ pid: process.pid }),
    );
    const npm = stubNpm();
    const busy = await lib.prewarm(work, { runNpm: npm.runNpm });
    expect(busy).toMatchObject({ ok: false, refused: true });
    expect(busy.reason).toContain("not idle");

    fs.rmSync(path.join(work, ".git", "flow-lifecycle-queue"), {
      recursive: true,
      force: true,
    });
    git(work, ["switch", "-q", "-c", "feature"]);
    const branch = await lib.prewarm(work, { runNpm: npm.runNpm });
    expect(branch).toMatchObject({ ok: false, refused: true });
    expect(branch.reason).toContain('on branch "feature"');
    expect(npm.calls).toHaveLength(0);
  });

  it("refuses ahead/diverged HEAD and a present git index.lock", async () => {
    const npm = stubNpm();
    write(work, "package-lock.json", '{"lockfileVersion":3,"ahead":1}\n');
    git(work, ["add", "."]);
    git(work, ["commit", "-q", "-m", "local ahead"]);
    const ahead = await lib.prewarm(work, { runNpm: npm.runNpm });
    expect(ahead).toMatchObject({ ok: false, refused: true });
    expect(ahead.reason).toContain("ahead of or diverged");

    git(work, ["reset", "-q", "--hard", "origin/develop"]);
    fs.writeFileSync(path.join(work, ".git", "index.lock"), "lock");
    const locked = await lib.prewarm(work, { runNpm: npm.runNpm });
    expect(locked).toMatchObject({
      ok: false,
      refused: true,
      reason: "git index.lock is present",
    });
    expect(npm.calls).toHaveLength(0);
  });

  it("reports a fetch failure as a failed result, not a refusal", async () => {
    fs.rmSync(remote, { recursive: true, force: true });
    const npm = stubNpm();
    const failed = await lib.prewarm(work, { runNpm: npm.runNpm });
    expect(failed).toMatchObject({ ok: false, refused: false });
    expect(failed.reason).toContain("git fetch origin develop failed");
    expect(npm.calls).toHaveLength(0);
  });

  it("fast-forwards origin/develop and installs only when the lockfile hash changes", async () => {
    const npm = stubNpm();
    const first = await lib.prewarm(work, { runNpm: npm.runNpm });
    expect(first).toMatchObject({
      ok: true,
      action: "up-to-date",
      installed: true,
    });
    expect(npm.calls).toHaveLength(1);
    expect(npm.calls[0].args).toEqual(["ci", "--no-audit", "--no-fund"]);

    const second = await lib.prewarm(work, { runNpm: npm.runNpm });
    expect(second).toMatchObject({
      ok: true,
      action: "up-to-date",
      installed: false,
    });
    expect(npm.calls).toHaveLength(1);

    const other = path.join(root, "other");
    git(root, ["clone", "-q", remote, other]);
    git(other, ["config", "user.email", "t@example.test"]);
    git(other, ["config", "user.name", "t"]);
    write(other, "package-lock.json", '{"lockfileVersion":3,"v":2}\n');
    git(other, ["add", "."]);
    git(other, ["commit", "-q", "-m", "bump lockfile"]);
    git(other, ["push", "-q", "origin", "develop"]);

    const third = await lib.prewarm(work, { runNpm: npm.runNpm });
    expect(third).toMatchObject({
      ok: true,
      action: "fast-forwarded",
      installed: true,
    });
    expect(npm.calls).toHaveLength(2);
    expect(
      JSON.parse(fs.readFileSync(path.join(work, "package-lock.json"), "utf8")),
    ).toEqual({ lockfileVersion: 3, v: 2 });
    expect(lib.readState(work).lockfileHash).toBe(lib.lockfileHash(work));

    const fourth = await lib.prewarm(work, { runNpm: npm.runNpm });
    expect(fourth).toMatchObject({ ok: true, installed: false });
    expect(npm.calls).toHaveLength(2);
  });

  it("does not record a lockfile state when npm ci fails", async () => {
    const npm = stubNpm();
    const failed = await lib.prewarm(work, {
      runNpm: (args, opts) => {
        npm.runNpm(args, opts);
        return 1;
      },
    });
    expect(failed).toMatchObject({
      ok: false,
      installed: false,
      reason: "npm ci failed with status 1",
    });
    expect(lib.readState(work).lockfileHash).toBeUndefined();
    const retry = await lib.prewarm(work, { runNpm: npm.runNpm });
    expect(retry).toMatchObject({ ok: true, installed: true });
    expect(npm.calls).toHaveLength(2);
  });
});
