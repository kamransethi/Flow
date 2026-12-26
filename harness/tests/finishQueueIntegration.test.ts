/** @jest-environment node */
/**
 * Temp-repo queued finish integration: FIFO serialisation, base revalidation,
 * clean develop, failure release, and wave ownership token re-entrancy.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawn, spawnSync } from "child_process";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const HELPER = path.join(REPO, "harness/tests/helpers/queuedFinish.js");
const { resolveQueueDir, createLifecycleQueue } = createRequire(__filename)(
  path.join(REPO, "harness/lib/lifecycleQueue.js"),
) as {
  resolveQueueDir(start?: string): string;
  createLifecycleQueue(opts: Record<string, unknown>): {
    acquire(opts: Record<string, unknown>): Promise<{
      token: string;
      release(): Promise<void>;
    }>;
  };
};
const { writeSpecAssociation } = createRequire(__filename)(
  path.join(REPO, "harness/lib/featureSpec.js"),
) as { writeSpecAssociation(worktree: string, spec: string): string };

const IDENTITY = {
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.test",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.test",
};
const ENV = { ...process.env, ...IDENTITY };
const SPEC = "specs/001-demo";

function git(root: string, args: string[]): string {
  const r = spawnSync("git", args, { cwd: root, encoding: "utf8", env: ENV });
  if (r.status !== 0)
    throw new Error(`git ${args.join(" ")}: ${r.stderr || r.stdout}`);
  return r.stdout.trim();
}

function write(root: string, rel: string, text: string): void {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
}

function initRepo(): string {
  const root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "finish-queue-repo-")),
  );
  git(root, ["init", "-q", "-b", "develop"]);
  write(root, ".gitignore", ".wt/\n.opencode/\nevents.jsonl\n");
  write(root, `${SPEC}/spec.md`, "# Feature Specification: demo\n");
  write(root, "base.txt", "base");
  git(root, ["add", "."]);
  git(root, ["commit", "-q", "-m", "base"]);
  return root;
}

function addBranch(
  root: string,
  name: string,
  files: Record<string, string>,
  { advanceBase = false } = {},
): string {
  const wt = path.join(root, ".wt", name);
  git(root, ["worktree", "add", "-q", "-b", `feat/${name}`, wt, "develop"]);
  for (const [rel, text] of Object.entries(files)) write(wt, rel, text);
  writeSpecAssociation(wt, SPEC);
  git(wt, ["add", "."]);
  git(wt, ["commit", "-q", "-m", `feature ${name}`]);
  if (advanceBase) {
    write(root, `base-${name}.txt`, `base-${name}`);
    git(root, ["add", "."]);
    git(root, ["commit", "-q", "-m", `advance base for ${name}`]);
  }
  return wt;
}

function parseEvents(
  file: string,
): Array<{ type: string; branch: string; at: number }> {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map(
      (line) =>
        JSON.parse(line) as { type: string; branch: string; at: number },
    );
}

async function waitFor(
  predicate: () => boolean,
  label: string,
  timeoutMs = 5000,
): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs)
      throw new Error(`Timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function spawnFinish(
  root: string,
  branch: string,
  eventsFile: string,
  extra: string[] = [],
  env: NodeJS.ProcessEnv = {},
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        HELPER,
        branch,
        eventsFile,
        "--base",
        "develop",
        "--spec",
        SPEC,
        ...extra,
      ],
      {
        cwd: root,
        env: { ...ENV, ...env },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += String(chunk)));
    child.stderr.on("data", (chunk) => (stderr += String(chunk)));
    child.once("error", reject);
    child.once("exit", (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

function runFinishSync(
  root: string,
  branch: string,
  eventsFile: string,
  extra: string[] = [],
  env: NodeJS.ProcessEnv = ENV,
): { code: number; stdout: string; stderr: string } {
  const r = spawnSync(
    process.execPath,
    [HELPER, branch, eventsFile, "--base", "develop", "--spec", SPEC, ...extra],
    { cwd: root, encoding: "utf8", env },
  );
  return { code: r.status ?? 1, stdout: r.stdout, stderr: r.stderr };
}

function expectQueueClean(root: string): void {
  const queueDir = resolveQueueDir(root);
  expect(fs.existsSync(path.join(queueDir, "owner.lock"))).toBe(false);
  const ticketsDir = path.join(queueDir, "tickets");
  const tickets = fs.existsSync(ticketsDir)
    ? fs.readdirSync(ticketsDir).filter((n) => n.endsWith(".json"))
    : [];
  expect(tickets).toEqual([]);
}

describe("queued finish integration", () => {
  jest.setTimeout(30000);
  const repos: string[] = [];
  afterEach(() => {
    while (repos.length) {
      const root = repos.pop()!;
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  function newRepo(): string {
    const root = initRepo();
    repos.push(root);
    return root;
  }

  it("serialises two finishes FIFO, merges in order and revalidates base after waiting", async () => {
    const root = newRepo();
    addBranch(root, "a", { "a.txt": "a" });
    addBranch(root, "b", { "b.txt": "b" });
    const eventsFile = path.join(root, "events.jsonl");
    const pA = spawnFinish(root, "feat/a", eventsFile, ["--gate-delay", "400"]);
    await waitFor(
      () =>
        parseEvents(eventsFile).some(
          (e) => e.type === "gate-start" && e.branch === "feat/a",
        ),
      "feat/a gate start",
    );
    const pB = spawnFinish(root, "feat/b", eventsFile, ["--gate-delay", "250"]);
    const [rA, rB] = await Promise.all([pA, pB]);
    expect(rA.code).toBe(0);
    expect(rB.code).toBe(0);

    const events = parseEvents(eventsFile);
    const gateAStart = events.find(
      (e) => e.type === "gate-start" && e.branch === "feat/a",
    )!;
    const gateAEnd = events.find(
      (e) => e.type === "gate-end" && e.branch === "feat/a",
    )!;
    const pushA = events.find(
      (e) => e.type === "push" && e.branch === "feat/a",
    )!;
    const gateBStart = events.find(
      (e) => e.type === "gate-start" && e.branch === "feat/b",
    )!;
    const gateBEnd = events.find(
      (e) => e.type === "gate-end" && e.branch === "feat/b",
    )!;
    expect(gateAStart.at).toBeLessThan(gateAEnd.at);
    expect(gateAEnd.at).toBeLessThan(pushA.at);
    expect(gateBStart.at).toBeGreaterThanOrEqual(pushA.at);
    expect(gateBStart.at).toBeLessThan(gateBEnd.at);
    expect(
      events.some((e) => e.type === "test-start" && e.branch === "feat/b"),
    ).toBe(true);

    const subjects = git(root, [
      "log",
      "--reverse",
      "--format=%s",
      "develop",
    ]).split(/\r?\n/);
    const featureA = subjects.indexOf("feature a");
    const featureB = subjects.indexOf("feature b");
    expect(featureA).toBeGreaterThanOrEqual(0);
    expect(featureB).toBeGreaterThan(featureA);
    expect(subjects).toContain("chore(state): record the cost of feat/a");
    expect(subjects).toContain("chore(state): record the cost of feat/b");
    expect(git(root, ["status", "--porcelain"])).toBe("");
    expectQueueClean(root);
  });

  it("releases the queue after gate, merge, post-merge test, cleanup and push failures", () => {
    const cases: Array<{
      name: string;
      setup: (root: string) => string;
      extra: string[];
      error: RegExp;
    }> = [
      {
        name: "gate",
        setup: (root) => {
          addBranch(root, "gate", { "g.txt": "g" });
          return "feat/gate";
        },
        extra: ["--gate-fail"],
        error: /gate failed/,
      },
      {
        name: "merge",
        setup: (root) => {
          write(root, "conflict.txt", "base");
          git(root, ["add", "."]);
          git(root, ["commit", "-q", "-m", "conflict base"]);
          addBranch(root, "merge", { "conflict.txt": "feature" });
          write(root, "conflict.txt", "develop");
          git(root, ["add", "."]);
          git(root, ["commit", "-q", "-m", "conflict develop"]);
          return "feat/merge";
        },
        extra: [],
        error: /Merging feat\/merge into develop failed/,
      },
      {
        name: "post-merge test",
        setup: (root) => {
          addBranch(root, "test", { "t.txt": "t" }, { advanceBase: true });
          return "feat/test";
        },
        extra: ["--test-fail"],
        error: /tests failed/,
      },
      {
        name: "cleanup",
        setup: (root) => {
          addBranch(root, "cleanup", { "c.txt": "c" });
          return "feat/cleanup";
        },
        extra: ["--cleanup-fail"],
        error: /cleanup failed/,
      },
      {
        name: "push",
        setup: (root) => {
          addBranch(root, "push", { "p.txt": "p" });
          return "feat/push";
        },
        extra: ["--push-fail"],
        error: /push failed/,
      },
    ];
    for (const testCase of cases) {
      const root = newRepo();
      const branch = testCase.setup(root);
      const events = path.join(root, "events.jsonl");
      const result = runFinishSync(root, branch, events, testCase.extra);
      expect(result.code).toBe(1);
      expect(result.stderr).toMatch(testCase.error);
      expectQueueClean(root);
    }
  });

  it("honours a matching parent token and rejects wrong or missing tokens", async () => {
    const root = newRepo();
    const wt = addBranch(root, "token", { "token.txt": "token" });
    const queueDir = resolveQueueDir(root);
    const makeQueue = () =>
      createLifecycleQueue({
        queueDir,
        isAlive: (pid: number) => pid === process.pid,
        waitPollMs: 10,
      });
    const parent = await makeQueue().acquire({
      branch: "feat/token",
      base: "develop",
      worktree: wt,
      command: "wave:finish",
    });
    const events = path.join(root, "events.jsonl");

    const matching = await spawnFinish(
      root,
      "feat/token",
      events,
      ["--gate-delay", "50"],
      { FLOW_LIFECYCLE_QUEUE_TOKEN: parent.token },
    );
    expect(matching.code).toBe(0);
    const ownerFile = path.join(queueDir, "owner.lock", "owner.json");
    expect(fs.existsSync(ownerFile)).toBe(true);
    expect(JSON.parse(fs.readFileSync(ownerFile, "utf8")).token).toBe(
      parent.token,
    );
    await parent.release();
    expectQueueClean(root);

    const root2 = newRepo();
    const wt2 = addBranch(root2, "wrong", { "wrong.txt": "wrong" });
    const queueDir2 = resolveQueueDir(root2);
    const parent2 = await createLifecycleQueue({
      queueDir: queueDir2,
      isAlive: (pid: number) => pid === process.pid,
      waitPollMs: 10,
    }).acquire({
      branch: "feat/wrong",
      base: "develop",
      worktree: wt2,
      command: "wave:finish",
    });
    const events2 = path.join(root2, "events.jsonl");
    const wrong = await spawnFinish(root2, "feat/wrong", events2, [], {
      FLOW_LIFECYCLE_QUEUE_TOKEN: "definitely-wrong",
    });
    expect(wrong.code).toBe(1);
    expect(wrong.stderr).toMatch(/already running/);

    const envNoToken: NodeJS.ProcessEnv = { ...ENV };
    delete envNoToken.FLOW_LIFECYCLE_QUEUE_TOKEN;
    const noToken = runFinishSync(root2, "feat/wrong", events2, [], envNoToken);
    expect(noToken.code).toBe(1);
    expect(noToken.stderr).toMatch(/already running/);
    const owner2 = path.join(queueDir2, "owner.lock", "owner.json");
    expect(fs.existsSync(owner2)).toBe(true);
    expect(JSON.parse(fs.readFileSync(owner2, "utf8")).token).toBe(
      parent2.token,
    );
    await parent2.release();
    expectQueueClean(root2);
  });
});
