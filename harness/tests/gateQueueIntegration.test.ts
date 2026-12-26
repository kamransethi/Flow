/** @jest-environment node */
/**
 * Phase 2 standalone gate queue integration: stamp fast path without queue,
 * stamp-miss queueing and inside-queue recheck, real-process FIFO contention
 * with a finish holder and gates, finish→gate token re-entrancy, failure and
 * signal cleanup, and fail-closed queue errors.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawn, spawnSync } from "child_process";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const GATE_WORKER = path.join(REPO, "harness/tests/helpers/gateQueueWorker.js");
const REAL_FINISH = path.join(REPO, "harness/tests/helpers/realFinish.js");
const GATE_CLI = path.join(REPO, "harness/bin/gate.js");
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
const gateLib = createRequire(__filename)(
  path.join(REPO, "harness/lib/gate.js"),
) as {
  stepsFor(worktree: string, base?: string): string[];
  stampPath(worktree: string): string;
};
const binGate = createRequire(__filename)(
  path.join(REPO, "harness/bin/gate.js"),
) as {
  gate(worktree: string, opts?: Record<string, unknown>): Promise<boolean>;
};
const validation = createRequire(__filename)(
  path.join(REPO, "harness/lib/validation.js"),
) as { loadManifest(): { always: string[] } };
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

const FAKE_STEP = `"use strict";
const fs = require("fs");
const name = process.argv[2];
const file = process.env.FLOW_TEST_EVENTS;
function event(type) {
  if (!file) return;
  fs.appendFileSync(
    file,
    JSON.stringify({ type, script: name, pid: process.pid, at: Date.now() }) + "\\n",
  );
}
event("step-start");
const slow = name === process.env.FLOW_TEST_SLOW_SCRIPT;
const ms = slow ? Number(process.env.FLOW_TEST_SLOW_MS || 250) : 5;
if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
event("step-end");
`;

function fakeGateScripts(): Record<string, string> {
  return Object.fromEntries(
    validation
      .loadManifest()
      .always.map((script) => [script, `node fake-step.js ${script}`]),
  );
}

function initRepo({ withFakeGate = false } = {}): string {
  const root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "gate-queue-repo-")),
  );
  git(root, ["init", "-q", "-b", "develop"]);
  write(root, ".gitignore", ".wt/\n.opencode/\nevents.jsonl\nevents.log*\n");
  write(root, `${SPEC}/spec.md`, "# Feature Specification: demo\n");
  write(root, "base.txt", "base");
  if (withFakeGate) {
    write(
      root,
      "package.json",
      `${JSON.stringify(
        {
          name: "fake-gate-repo",
          version: "1.0.0",
          private: true,
          scripts: fakeGateScripts(),
        },
        null,
        2,
      )}\n`,
    );
    write(root, "fake-step.js", FAKE_STEP);
  }
  git(root, ["add", "."]);
  git(root, ["commit", "-q", "-m", "base"]);
  return root;
}

function addBranch(
  root: string,
  name: string,
  files: Record<string, string>,
): string {
  const wt = path.join(root, ".wt", name);
  git(root, ["worktree", "add", "-q", "-b", `feat/${name}`, wt, "develop"]);
  for (const [rel, text] of Object.entries(files)) write(wt, rel, text);
  writeSpecAssociation(wt, SPEC);
  git(wt, ["add", "."]);
  git(wt, ["commit", "-q", "-m", `feature ${name}`]);
  return wt;
}

function writeStamp(worktree: string, base = "develop"): void {
  const steps = gateLib.stepsFor(worktree, base);
  fs.writeFileSync(
    gateLib.stampPath(worktree),
    `${JSON.stringify(
      {
        head: git(worktree, ["rev-parse", "HEAD"]),
        tier: "full",
        steps,
        results: steps.map((script) => ({ script, ok: true, ms: 0 })),
        platform: process.platform,
        at: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
  );
}

function ticketCount(root: string): number {
  const dir = path.join(resolveQueueDir(root), "tickets");
  return fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((name) => name.endsWith(".json")).length
    : 0;
}

function ownerRecord(root: string): Record<string, unknown> {
  return JSON.parse(
    fs.readFileSync(
      path.join(resolveQueueDir(root), "owner.lock", "owner.json"),
      "utf8",
    ),
  ) as Record<string, unknown>;
}

function expectQueueClean(root: string): void {
  const queueDir = resolveQueueDir(root);
  expect(fs.existsSync(path.join(queueDir, "owner.lock"))).toBe(false);
  expect(ticketCount(root)).toBe(0);
}

function parseEvents(
  file: string,
): Array<Record<string, unknown> & { type: string; at: number }> {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map(
      (line) =>
        JSON.parse(line) as Record<string, unknown> & {
          type: string;
          at: number;
        },
    );
}

async function waitFor(
  predicate: () => boolean,
  label: string,
  timeoutMs = 8000,
): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs)
      throw new Error(`Timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

type SpawnResult = { code: number; stdout: string; stderr: string };

function runChild(
  args: string[],
  {
    cwd,
    env = {},
  }: {
    cwd: string;
    env?: NodeJS.ProcessEnv;
  },
): Promise<SpawnResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      cwd,
      env: { ...ENV, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += String(chunk)));
    child.stderr.on("data", (chunk) => (stderr += String(chunk)));
    child.once("error", reject);
    child.once("exit", (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

function spawnWorker(
  worktree: string,
  id: string,
  eventsFile: string,
  holdMs: number,
  extra: string[] = [],
  env: NodeJS.ProcessEnv = {},
): Promise<SpawnResult> {
  return runChild(
    [GATE_WORKER, worktree, id, eventsFile, String(holdMs), ...extra],
    { cwd: worktree, env },
  );
}

function runCli(
  worktree: string,
  args: string[] = [],
  env: NodeJS.ProcessEnv = {},
): Promise<SpawnResult> {
  return runChild([GATE_CLI, ...args], { cwd: worktree, env });
}

async function holdQueue(
  root: string,
  {
    branch,
    base = "develop",
    command = "feature:finish",
    worktree = root,
  }: { branch: string; base?: string; command?: string; worktree?: string },
): Promise<{ token: string; release(): Promise<void> }> {
  const queue = createLifecycleQueue({
    queueDir: resolveQueueDir(root),
    waitPollMs: 10,
  });
  return queue.acquire({ branch, base, worktree, command });
}

describe("gate queue integration", () => {
  jest.setTimeout(60000);
  const repos: string[] = [];
  afterEach(() => {
    while (repos.length) {
      const root = repos.pop()!;
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  function newRepo(opts?: { withFakeGate?: boolean }): string {
    const root = initRepo(opts);
    repos.push(root);
    return root;
  }

  it("stamp-pass gate CLI returns without the queue even while finish holds it", async () => {
    const root = newRepo();
    const holder = await holdQueue(root, { branch: "feat/holder" });
    try {
      writeStamp(root);
      const before = ticketCount(root);
      const started = Date.now();
      const result = await runCli(root);
      expect(result.code).toBe(0);
      expect(result.stdout).toContain("gate: already passed on this HEAD.");
      expect(Date.now() - started).toBeLessThan(4000);
      expect(ticketCount(root)).toBe(before);
      expect(ownerRecord(root).token).toBe(holder.token);
      expect(ownerRecord(root).branch).toBe("feat/holder");
    } finally {
      await holder.release();
    }
    expectQueueClean(root);
  });

  it("standalone gate CLI on a stamp miss runs steps through the queue and stamps", async () => {
    const root = newRepo({ withFakeGate: true });
    const events = path.join(root, "events.jsonl");
    const result = await runCli(root, [], { FLOW_TEST_EVENTS: events });
    expect(result.code).toBe(0);
    expect(result.stdout).toContain(
      "gate-queue: acquired for develop into develop",
    );
    expect(result.stdout).toContain("gate: npm run build:debug");
    expect(result.stdout).toContain("gate: passed, HEAD stamped. Log:");
    expect(fs.existsSync(gateLib.stampPath(root))).toBe(true);
    expect(
      parseEvents(events).filter((e) => e.type === "step-start"),
    ).toHaveLength(validation.loadManifest().always.length);
    expectQueueClean(root);
  });

  it("queues a stamp miss, rechecks the stamp inside the queue and skips steps when it becomes valid", async () => {
    const root = newRepo();
    const holder = await holdQueue(root, { branch: "feat/holder" });
    const logs: string[] = [];
    const runGate = jest.fn(() => ({
      ok: true,
      failed: null,
      stamped: true,
      log: "unused.log",
      results: [],
    }));
    try {
      const settled = binGate.gate(root, {
        base: "develop",
        branch: "feat/gate",
        noSignals: true,
        log: (line: string) => logs.push(line),
        error: (line: string) => logs.push(`error: ${line}`),
        runGate,
      });
      await waitFor(() => ticketCount(root) === 2, "gate waiter ticket");
      expect(runGate).not.toHaveBeenCalled();
      writeStamp(root, "develop");
      await holder.release();
      await expect(settled).resolves.toBe(true);
    } finally {
      if (fs.existsSync(path.join(resolveQueueDir(root), "owner.lock")))
        await holder.release();
    }
    expect(runGate).not.toHaveBeenCalled();
    expect(logs.join("\n")).toContain("gate-queue:");
    expect(logs.join("\n")).toContain("gate: already passed on this HEAD.");
    expectQueueClean(root);
  });

  it("finish→gate runs the real gate under the finish owner without deadlock or a nested ticket", async () => {
    const root = newRepo({ withFakeGate: true });
    const wt = addBranch(root, "x", { "feature.txt": "feature" });
    const events = path.join(root, "events.jsonl");
    const child = runChild([REAL_FINISH, "feat/x", SPEC, "--base", "develop"], {
      cwd: root,
      env: {
        FLOW_TEST_EVENTS: events,
        FLOW_TEST_SLOW_SCRIPT: "build:debug",
        FLOW_TEST_SLOW_MS: "1500",
      },
    });
    await waitFor(
      () =>
        parseEvents(events).some(
          (e) => e.type === "step-start" && e.script === "build:debug",
        ),
      "real gate step start",
    );
    const owner = ownerRecord(root);
    expect(owner.command).toBe("feature:finish");
    expect(owner.branch).toBe("feat/x");
    expect(ticketCount(root)).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 120));
    const ownerAgain = ownerRecord(root);
    expect(ownerAgain.token).toBe(owner.token);
    expect(ownerAgain.command).toBe("feature:finish");
    expect(ticketCount(root)).toBe(1);
    const result = await child;
    expect(result.code).toBe(0);
    expect(result.stderr).toBe("");
    expect(
      parseEvents(events).filter((e) => e.type === "step-start"),
    ).toHaveLength(validation.loadManifest().always.length);
    expect(fs.readFileSync(path.join(root, "feature.txt"), "utf8")).toBe(
      "feature",
    );
    expect(fs.readFileSync(path.join(root, SPEC, "cost.md"), "utf8")).toContain(
      "`feat/x`",
    );
    expect(fs.existsSync(wt)).toBe(false);
    expectQueueClean(root);
  });

  it("serialises standalone gates FIFO behind a finish holder with max concurrency = 1", async () => {
    const root = newRepo();
    const wtA = addBranch(root, "a", { "a.txt": "a" });
    const wtB = addBranch(root, "b", { "b.txt": "b" });
    const events = path.join(root, "events.jsonl");
    const append = (value: Record<string, unknown>) =>
      fs.appendFileSync(events, `${JSON.stringify(value)}\n`);
    const holder = await holdQueue(root, { branch: "feat/holder" });
    append({ type: "holder-start", id: "holder", at: Date.now() });
    try {
      const pA = spawnWorker(wtA, "gA", events, 180);
      await waitFor(() => ticketCount(root) === 2, "gate A ticket");
      await new Promise((resolve) => setTimeout(resolve, 30));
      const pB = spawnWorker(wtB, "gB", events, 120);
      await waitFor(() => ticketCount(root) === 3, "gate B ticket");
      append({ type: "holder-end", id: "holder", at: Date.now() });
      await holder.release();
      const [rA, rB] = await Promise.all([pA, pB]);
      expect(rA.code).toBe(0);
      expect(rB.code).toBe(0);
      expect(rA.stdout).toContain("gate-queue:");
      expect(rA.stdout).toMatch(
        /waiting at position \d+: holder feature:finish feat\/holder \(pid \d+\) for .*; waited .*/,
      );
      expect(rB.stdout).toMatch(/holder feature:finish feat\/holder/);
    } finally {
      if (fs.existsSync(path.join(resolveQueueDir(root), "owner.lock")))
        await holder.release();
    }

    const eventsList = parseEvents(events);
    const at = (type: string, id: string) =>
      eventsList.find((e) => e.type === type && e.id === id)!.at;
    const holderStart = at("holder-start", "holder");
    const holderEnd = at("holder-end", "holder");
    const aStart = at("step-start", "gA");
    const aEnd = at("step-end", "gA");
    const bStart = at("step-start", "gB");
    const bEnd = at("step-end", "gB");
    expect(holderStart).toBeLessThanOrEqual(holderEnd);
    expect(holderEnd).toBeLessThanOrEqual(aStart);
    expect(aStart).toBeLessThan(aEnd);
    expect(aEnd).toBeLessThanOrEqual(bStart);
    expect(bStart).toBeLessThan(bEnd);
    const edges = [
      { at: holderStart, delta: 1 },
      { at: holderEnd, delta: -1 },
      { at: aStart, delta: 1 },
      { at: aEnd, delta: -1 },
      { at: bStart, delta: 1 },
      { at: bEnd, delta: -1 },
    ].sort((x, y) => x.at - y.at || x.delta - y.delta);
    let active = 0;
    let maxConcurrent = 0;
    for (const edge of edges) {
      active += edge.delta;
      maxConcurrent = Math.max(maxConcurrent, active);
    }
    expect(maxConcurrent).toBe(1);
    expectQueueClean(root);
  });

  it("queues two gates on the same branch+base FIFO instead of failing duplicate", async () => {
    const root = newRepo();
    const events = path.join(root, "events.jsonl");
    const releaseFile = path.join(root, "release-g1");
    const p1 = spawnWorker(root, "g1", events, 20, [
      "--release-file",
      releaseFile,
    ]);
    await waitFor(
      () =>
        parseEvents(events).some(
          (e) => e.type === "step-start" && e.id === "g1",
        ),
      "first gate step start",
    );
    await new Promise((resolve) => setTimeout(resolve, 30));
    const p2 = spawnWorker(root, "g2", events, 20);
    await waitFor(() => ticketCount(root) === 2, "second gate ticket");
    fs.writeFileSync(releaseFile, "go\n");
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.code).toBe(0);
    expect(r2.code).toBe(0);
    const eventsList = parseEvents(events);
    const at = (type: string, id: string) =>
      eventsList.find((e) => e.type === type && e.id === id)!.at;
    expect(at("step-end", "g1")).toBeLessThanOrEqual(at("step-start", "g2"));
    expect(r2.stdout).toMatch(/holder gate develop/);
    expectQueueClean(root);
  });

  it("ignores bypass-like CLI flags on a stamp-miss gate and still waits in the queue", async () => {
    const root = newRepo({ withFakeGate: true });
    const events = path.join(root, "events.jsonl");
    const holder = await holdQueue(root, { branch: "feat/holder" });
    try {
      const child = runCli(root, ["--no-queue"], {
        FLOW_TEST_EVENTS: events,
      });
      await waitFor(() => ticketCount(root) === 2, "gate waiter ticket");
      expect(parseEvents(events).some((e) => e.type === "step-start")).toBe(
        false,
      );
      await holder.release();
      const result = await child;
      expect(result.code).toBe(0);
      expect(parseEvents(events).some((e) => e.type === "step-start")).toBe(
        true,
      );
    } finally {
      if (fs.existsSync(path.join(resolveQueueDir(root), "owner.lock")))
        await holder.release();
    }
    expectQueueClean(root);
  });

  it("does not honour FLOW_LIFECYCLE_QUEUE_TOKEN as a standalone gate bypass", async () => {
    const root = newRepo();
    const wt = addBranch(root, "a", { "a.txt": "a" });
    const holder = await holdQueue(root, {
      branch: "feat/a",
      worktree: wt,
    });
    const events = path.join(root, "events.jsonl");
    try {
      const child = spawnWorker(wt, "env-token", events, 50, [], {
        FLOW_LIFECYCLE_QUEUE_TOKEN: holder.token,
      });
      await waitFor(() => ticketCount(root) === 2, "gate waiter ticket");
      expect(parseEvents(events).some((e) => e.type === "step-start")).toBe(
        false,
      );
      await holder.release();
      const result = await child;
      expect(result.code).toBe(0);
      expect(parseEvents(events).some((e) => e.type === "step-start")).toBe(
        true,
      );
    } finally {
      if (fs.existsSync(path.join(resolveQueueDir(root), "owner.lock")))
        await holder.release();
    }
    expectQueueClean(root);
  });

  it("removes the waiter's ticket and exits 130 when aborted while waiting", async () => {
    const root = newRepo();
    const holder = await holdQueue(root, { branch: "feat/holder" });
    const controller = new AbortController();
    const runGate = jest.fn();
    const errors: string[] = [];
    try {
      const pending = binGate.gate(root, {
        base: "develop",
        branch: "feat/gate",
        noSignals: true,
        signal: controller.signal,
        gatePassed: () => false,
        runGate,
        log: () => {},
        error: (line: string) => errors.push(line),
      });
      await waitFor(() => ticketCount(root) === 2, "gate waiter ticket");
      controller.abort();
      await expect(pending).rejects.toMatchObject({ exitCode: 130 });
    } finally {
      await holder.release();
    }
    expect(runGate).not.toHaveBeenCalled();
    expectQueueClean(root);
  });

  it("hands SIGINT/SIGTERM waiting exits 130/143 with ticket cleanup and releases after a running-step signal", async () => {
    for (const [signal, code] of [
      ["SIGINT", 130],
      ["SIGTERM", 143],
    ] as const) {
      const root = newRepo();
      const events = path.join(root, "events.jsonl");
      const holder = await holdQueue(root, { branch: "feat/holder" });
      const trigger = path.join(root, `trigger-${signal}`);
      try {
        const child = spawnWorker(root, `sig-${signal}`, events, 20, [
          "--emit-signal",
          signal,
          "--emit-signal-file",
          trigger,
        ]);
        await waitFor(() => ticketCount(root) === 2, "gate waiter ticket");
        fs.writeFileSync(trigger, "go\n");
        const result = await child;
        expect(result.code).toBe(code);
        expect(result.stderr).toContain(
          "Interrupted while waiting for the gate queue.",
        );
        expect(parseEvents(events).some((e) => e.type === "step-start")).toBe(
          false,
        );
        expect(ticketCount(root)).toBe(1);
      } finally {
        await holder.release();
      }
      expectQueueClean(root);
    }

    const runRoot = newRepo();
    const runEvents = path.join(runRoot, "events.jsonl");
    const result = await spawnWorker(runRoot, "sig-run", runEvents, 300, [
      "--signal-in-step",
      "SIGTERM",
    ]);
    expect(result.code).toBe(143);
    expect(
      parseEvents(runEvents).some(
        (e) => e.type === "step-end" && e.id === "sig-run",
      ),
    ).toBe(true);
    expectQueueClean(runRoot);
  });

  it("releases the queue when a gate step fails", async () => {
    const root = newRepo();
    const events = path.join(root, "events.jsonl");
    const result = await spawnWorker(root, "fail", events, 20, ["--fail"]);
    expect(result.code).toBe(1);
    expect(result.stderr).toMatch(/gate: npm run fake failed/);
    expect(
      parseEvents(events).some((e) => e.type === "step-end" && e.id === "fail"),
    ).toBe(true);
    expectQueueClean(root);
  });

  it("fails closed without running steps on corrupt or unwritable queue state and on a wrong token", async () => {
    const corruptRoot = newRepo();
    const queueDir = resolveQueueDir(corruptRoot);
    fs.mkdirSync(path.join(queueDir, "owner.lock"), { recursive: true });
    fs.writeFileSync(path.join(queueDir, "owner.lock", "owner.json"), "{ bad");
    const corruptRun = jest.fn();
    const corruptErrors: string[] = [];
    const corruptOk = await binGate.gate(corruptRoot, {
      base: "develop",
      branch: "feat/gate",
      noSignals: true,
      gatePassed: () => false,
      runGate: corruptRun,
      log: () => {},
      error: (line: string) => corruptErrors.push(line),
    });
    expect(corruptOk).toBe(false);
    expect(corruptRun).not.toHaveBeenCalled();
    expect(corruptErrors.join("\n")).toMatch(
      /Corrupt lifecycle queue metadata/,
    );
    expect(fs.existsSync(path.join(queueDir, "owner.lock"))).toBe(true);

    const blockedRoot = newRepo();
    const blockedQueue = resolveQueueDir(blockedRoot);
    fs.mkdirSync(path.dirname(blockedQueue), { recursive: true });
    fs.writeFileSync(blockedQueue, "not a directory");
    const blockedRun = jest.fn();
    const blockedErrors: string[] = [];
    const blockedOk = await binGate.gate(blockedRoot, {
      base: "develop",
      branch: "feat/gate",
      noSignals: true,
      gatePassed: () => false,
      runGate: blockedRun,
      log: () => {},
      error: (line: string) => blockedErrors.push(line),
    });
    expect(blockedOk).toBe(false);
    expect(blockedRun).not.toHaveBeenCalled();
    expect(blockedErrors.join("\n")).toMatch(
      /Cannot initialise lifecycle queue|Lifecycle queue mkdir failed/,
    );

    const tokenRoot = newRepo();
    const tokenHolder = await holdQueue(tokenRoot, { branch: "feat/x" });
    const wrongRun = jest.fn();
    const wrongErrors: string[] = [];
    try {
      const wrongOk = await binGate.gate(tokenRoot, {
        base: "develop",
        branch: "feat/x",
        queueToken: "definitely-wrong",
        noSignals: true,
        gatePassed: () => false,
        runGate: wrongRun,
        log: () => {},
        error: (line: string) => wrongErrors.push(line),
      });
      expect(wrongOk).toBe(false);
      expect(wrongRun).not.toHaveBeenCalled();
      expect(wrongErrors.join("\n")).toMatch(
        /token does not match|already running/,
      );
      expect(ownerRecord(tokenRoot).token).toBe(tokenHolder.token);
    } finally {
      await tokenHolder.release();
    }
    expectQueueClean(tokenRoot);
  });
});
