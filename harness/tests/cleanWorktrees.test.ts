/** @jest-environment node */
/**
 * ADR 0019: `node harness/bin/clean-worktrees.js [--apply] [--base develop]` removes
 * every linked worktree whose branch is merged into the base, is clean, is not
 * locked and has had at least one commit of its own; it deletes the branch with
 * `git branch -d`. Everything else is kept and reported with a reason. Without
 * `--apply` it only reports.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawn, spawnSync } from "child_process";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const SCRIPT = path.join(REPO, "harness/bin/clean-worktrees.js");
const lib = createRequire(__filename)(
  path.join(REPO, "harness/lib/worktreeCleanup.js"),
) as {
  parseWorktreeList(
    text: string,
  ): Array<{ path: string; branch: string | null; locked: boolean }>;
  keptIgnoredFiles(statusText: string): string[];
  decide(facts: {
    isMain: boolean;
    branch: string | null;
    locked: boolean;
    merged: boolean;
    dirty: boolean;
    ownCommits: number;
  }): { action: "remove" | "keep"; reason: string };
};

const ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.test",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.test",
};

let root: string;

function git(args: string[], cwd = root): string {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", env: ENV });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
}

function commit(cwd: string, file: string): void {
  fs.writeFileSync(path.join(cwd, file), file);
  git(["add", file], cwd);
  git(["commit", "-q", "-m", file], cwd);
}

function addWorktree(name: string): string {
  const wt = path.join(root, ".wt", name);
  git(["worktree", "add", "-q", "-b", name, wt, "develop"]);
  return wt;
}

function run(...args: string[]): { status: number | null; output: string } {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: root,
    encoding: "utf8",
    env: ENV,
  });
  return { status: r.status, output: r.stdout + r.stderr };
}

beforeEach(() => {
  root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "clean-worktrees-")),
  );
  git(["init", "-q", "-b", "develop"]);
  fs.writeFileSync(path.join(root, ".gitignore"), ".wt/\n.env\nnode_modules\n");
  git(["add", ".gitignore"]);
  commit(root, "base.txt");
  git(["branch", "release"]);

  const merged = addWorktree("feat-merged");
  commit(merged, "merged.txt");
  fs.mkdirSync(path.join(merged, "node_modules"));
  fs.writeFileSync(path.join(merged, "node_modules/x.js"), "rebuildable");
  const secret = addWorktree("feat-secret");
  commit(secret, "secret.txt");
  fs.writeFileSync(path.join(secret, ".env"), "KEY=local");
  const dirty = addWorktree("feat-dirty");
  commit(dirty, "dirty.txt");
  fs.writeFileSync(path.join(dirty, "dirty.txt"), "edited");
  addWorktree("feat-fresh");
  const unmerged = addWorktree("feat-unmerged");
  commit(unmerged, "unmerged.txt");
  const locked = addWorktree("feat-locked");
  commit(locked, "locked.txt");
  git(["worktree", "lock", locked]);

  git([
    "merge",
    "-q",
    "--no-edit",
    "feat-merged",
    "feat-dirty",
    "feat-locked",
    "feat-secret",
  ]);
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("clean-worktrees", () => {
  it("reports without removing anything by default", () => {
    const r = run();
    expect(r.status).toBe(0);
    expect(r.output).toMatch(/remove\s+feat-merged/);
    expect(r.output).toMatch(/keep\s+feat-dirty.*uncommitted/);
    expect(r.output).toMatch(/keep\s+feat-fresh.*no commits/);
    expect(r.output).toMatch(/keep\s+feat-unmerged.*not merged/);
    expect(r.output).toMatch(/keep\s+feat-locked.*locked/);
    expect(r.output).toMatch(/keep\s+feat-secret.*ignored files.*\.env/);
    expect(fs.existsSync(path.join(root, ".wt/feat-merged"))).toBe(true);
  });

  it("removes only merged, clean, unlocked worktrees and their branches with --apply", () => {
    const r = run("--apply");
    expect(r.status).toBe(0);
    expect(fs.existsSync(path.join(root, ".wt/feat-merged"))).toBe(false);
    const branches = git(["branch", "--format=%(refname:short)"]).split("\n");
    expect(branches).not.toContain("feat-merged");
    for (const kept of [
      "feat-dirty",
      "feat-fresh",
      "feat-unmerged",
      "feat-locked",
      "feat-secret",
    ]) {
      expect(branches).toContain(kept);
      expect(fs.existsSync(path.join(root, ".wt", kept))).toBe(true);
    }
  });

  it("deletes a branch merged into the base even when the main checkout is on an older branch", () => {
    git(["switch", "-q", "release"]);
    const r = run("--apply");
    expect(r.output).not.toContain("failed");
    expect(
      git(["branch", "--format=%(refname:short)"]).split("\n"),
    ).not.toContain("feat-merged");
  });

  it("never touches the main checkout", () => {
    expect(
      lib.decide({
        isMain: true,
        branch: "develop",
        locked: false,
        merged: true,
        dirty: false,
        ownCommits: 3,
      }).action,
    ).toBe("keep");
  });

  it("keeps a detached worktree", () => {
    expect(
      lib.decide({
        isMain: false,
        branch: null,
        locked: false,
        merged: true,
        dirty: false,
        ownCommits: 1,
      }).action,
    ).toBe("keep");
  });

  it("treats build output and generated files as rebuildable, anything else ignored as worth keeping", () => {
    expect(
      lib.keptIgnoredFiles(
        "!! dist/\n!! node_modules/\n!! tmp/a.log\n!! src/webview/editor.generated.css\n!! .env\n!! notes/draft.md\n",
      ),
    ).toEqual([".env", "notes/draft.md"]);
  });

  it("treats nested build output (Playwright harness bundle, VitePress dist) as rebuildable", () => {
    expect(
      lib.keptIgnoredFiles(
        "!! src/__tests__/playwright/harness/_css/Assistant-Bold.woff2\n!! src/__tests__/playwright/harness/editor.js\n!! docs/site/.vitepress/dist/\n!! docs/site/.vitepress/cache/\n!! src/secret.local.json\n",
      ),
    ).toEqual(["src/secret.local.json"]);
  });

  it("removes a merged worktree that linked the main node_modules without touching the target", () => {
    const mainModules = path.join(root, "node_modules");
    fs.mkdirSync(mainModules, { recursive: true });
    fs.writeFileSync(path.join(mainModules, "keep.txt"), "keep");
    const wt = addWorktree("feat/linked");
    commit(wt, "linked.txt");
    git(["merge", "-q", "feat/linked"]);
    fs.symlinkSync(
      mainModules,
      path.join(wt, "node_modules"),
      process.platform === "win32" ? "junction" : "dir",
    );

    expect(run("--apply").status).toBe(0);

    expect(fs.existsSync(wt)).toBe(false);
    expect(fs.readFileSync(path.join(mainModules, "keep.txt"), "utf8")).toBe(
      "keep",
    );
  });

  it("sweeps unregistered leftover checkouts, their merged branches and trash", () => {
    const orphan = path.join(root, ".opencode", "worktrees", "old-orphan");
    fs.mkdirSync(orphan, { recursive: true });
    fs.writeFileSync(path.join(orphan, "leftover.txt"), "left");
    const aged = new Date(Date.now() - 10 * 60_000);
    fs.utimesSync(orphan, aged, aged);
    git(["branch", "old-orphan"]);
    const trash = path.join(
      root,
      ".opencode",
      "worktrees",
      ".trash",
      "leftover",
    );
    fs.mkdirSync(trash, { recursive: true });
    fs.writeFileSync(path.join(trash, "x.txt"), "x");
    const stray = path.join(
      root,
      ".opencode",
      "worktrees",
      ".trash",
      "stray.txt",
    );
    fs.writeFileSync(stray, "x");

    const r = run("--apply");

    expect(r.status).toBe(0);
    expect(r.output).toMatch(/remove\s+old-orphan.*unregistered leftover/);
    expect(fs.existsSync(orphan)).toBe(false);
    expect(fs.existsSync(trash)).toBe(false);
    expect(fs.existsSync(stray)).toBe(false);
    expect(
      git(["branch", "--format=%(refname:short)"]).split("\n"),
    ).not.toContain("old-orphan");
  });

  it("unlinks a junction inside a leftover before deleting it", () => {
    const target = path.join(root, "target-deps");
    fs.mkdirSync(target, { recursive: true });
    fs.writeFileSync(path.join(target, "keep.txt"), "keep");
    const orphan = path.join(root, ".opencode", "worktrees", "link-orphan");
    fs.mkdirSync(orphan, { recursive: true });
    fs.symlinkSync(
      target,
      path.join(orphan, "node_modules"),
      process.platform === "win32" ? "junction" : "dir",
    );
    const aged = new Date(Date.now() - 10 * 60_000);
    fs.utimesSync(orphan, aged, aged);

    expect(run("--apply").status).toBe(0);

    expect(fs.existsSync(orphan)).toBe(false);
    expect(fs.readFileSync(path.join(target, "keep.txt"), "utf8")).toBe("keep");
  });

  it("restores a worktree when deleting its merged branch fails", () => {
    const wt = addWorktree("feat-restore");
    commit(wt, "restore.txt");
    git(["merge", "-q", "feat-restore"]);
    const lock = path.join(root, ".git", "refs", "heads", "feat-restore.lock");
    fs.mkdirSync(path.dirname(lock), { recursive: true });
    fs.writeFileSync(lock, "locked");

    const r = run("--apply");

    expect(r.status).toBe(0);
    expect(r.output).toMatch(/keep\s+feat-restore.*remove failed/);
    expect(fs.existsSync(wt)).toBe(true);
    expect(git(["worktree", "list", "--porcelain"])).toContain(
      wt.replace(/\\/g, "/"),
    );
    expect(git(["branch", "--format=%(refname:short)"]).split("\n")).toContain(
      "feat-restore",
    );
  });

  it("keeps a cwd-locked worktree registered and cleans it after the process leaves", async () => {
    const locked = addWorktree("feat-cwd");
    commit(locked, "cwd.txt");
    git(["merge", "-q", "feat-cwd"]);
    const child = spawn(
      process.execPath,
      ["-e", "setTimeout(() => {}, 30000)"],
      { cwd: locked, stdio: "ignore" },
    );
    await new Promise<void>((resolve, reject) => {
      child.once("spawn", () => resolve());
      child.once("error", reject);
    });
    try {
      const r = run("--apply");
      if (process.platform === "win32") {
        expect(r.status).toBe(0);
        expect(r.output).toMatch(/keep\s+feat-cwd.*directory is in use/);
        expect(fs.existsSync(locked)).toBe(true);
        expect(git(["worktree", "list", "--porcelain"])).toContain(
          locked.replace(/\\/g, "/"),
        );
        expect(
          git(["branch", "--format=%(refname:short)"]).split("\n"),
        ).toContain("feat-cwd");
      } else {
        expect(fs.existsSync(locked)).toBe(false);
      }
    } finally {
      child.kill();
      await new Promise<void>((resolve) => child.once("exit", () => resolve()));
    }
    const again = run("--apply");
    expect(again.status).toBe(0);
    expect(fs.existsSync(locked)).toBe(false);
    expect(
      git(["branch", "--format=%(refname:short)"]).split("\n"),
    ).not.toContain("feat-cwd");
  }, 15000);

  it("parses git worktree list --porcelain", () => {
    const parsed = lib.parseWorktreeList(
      "worktree /r\nHEAD abc\nbranch refs/heads/develop\n\nworktree /r/.wt/x\nHEAD def\nbranch refs/heads/feat/x\nlocked busy\n\nworktree /r/.wt/d\nHEAD 123\ndetached\n",
    );
    expect(parsed).toEqual([
      expect.objectContaining({ path: "/r", branch: "develop", locked: false }),
      expect.objectContaining({
        path: "/r/.wt/x",
        branch: "feat/x",
        locked: true,
        lockReason: "busy",
      }),
      expect.objectContaining({
        path: "/r/.wt/d",
        branch: null,
        locked: false,
      }),
    ]);
  });
});
