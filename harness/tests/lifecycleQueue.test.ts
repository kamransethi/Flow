/** @jest-environment node */
/**
 * Unit and failure-injection tests for the repo-wide FIFO lifecycle queue.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const { createLifecycleQueue, resolveQueueDir } = createRequire(__filename)(
  path.join(REPO, "harness/lib/lifecycleQueue.js"),
) as {
  createLifecycleQueue(opts: Record<string, unknown>): {
    acquire(opts: Record<string, unknown>): Promise<{
      token: string;
      ticketFile: string | null;
      alreadyOwner: boolean;
      release(): Promise<void>;
    }>;
    queueDir: string;
  };
  resolveQueueDir(start?: string): string;
};

const IDENTITY = {
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.test",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.test",
};
const ENV = { ...process.env, ...IDENTITY };

function tempDir(label: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), `${label}-`));
}

function defaultSleep(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function queueFor(
  dir: string,
  pid = 101,
  overrides: Record<string, unknown> = {},
) {
  return createLifecycleQueue({
    queueDir: dir,
    pid,
    sleep: defaultSleep,
    waitPollMs: 1,
    logEveryMs: 0,
    retryDelayMs: 1,
    maxFsRetries: 3,
    ...overrides,
  });
}

async function waitFor(
  predicate: () => boolean,
  label = "condition",
  timeoutMs = 3000,
): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs)
      throw new Error(`Timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

function ticketFiles(dir: string): string[] {
  const tickets = path.join(dir, "tickets");
  return fs.existsSync(tickets)
    ? fs.readdirSync(tickets).filter((name) => name.endsWith(".json"))
    : [];
}

function writeOwnerRecord(dir: string, record: Record<string, unknown>): void {
  fs.mkdirSync(path.join(dir, "owner.lock"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "owner.lock", "owner.json"),
    JSON.stringify(record, null, 2),
  );
}

function record(overrides: Record<string, unknown> = {}) {
  return {
    version: 1,
    token: "dead-owner-token",
    pid: 999,
    branch: "feat/dead",
    base: "develop",
    worktree: "/tmp/dead",
    command: "feature:finish",
    createdAtMs: 1000,
    startedAtMs: 1000,
    ...overrides,
  };
}

describe("lifecycle queue primitive", () => {
  let dir: string;
  beforeEach(() => {
    dir = tempDir("lifecycle-queue");
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("serves waiters in FIFO order without overlap", async () => {
    const live = new Set([101, 102, 103]);
    let clock = 1000;
    const now = () => ++clock;
    const qA = queueFor(dir, 101, { now, isAlive: (p: number) => live.has(p) });
    const qB = queueFor(dir, 102, { now, isAlive: (p: number) => live.has(p) });
    const qC = queueFor(dir, 103, { now, isAlive: (p: number) => live.has(p) });
    const order: string[] = [];
    const a = await qA.acquire({ branch: "feat/a", command: "test" });
    let bHandle: Awaited<ReturnType<typeof qB.acquire>> | undefined;
    const pB = qB
      .acquire({ branch: "feat/b", command: "test" })
      .then((handle) => {
        order.push("b");
        bHandle = handle;
        return handle;
      });
    await waitFor(() => ticketFiles(dir).length === 2, "ticket B");
    const pC = qC
      .acquire({ branch: "feat/c", command: "test" })
      .then((handle) => {
        order.push("c");
        return handle;
      });
    await waitFor(() => ticketFiles(dir).length === 3, "ticket C");
    await a.release();
    await pB;
    expect(order).toEqual(["b"]);
    expect(
      JSON.parse(
        fs.readFileSync(path.join(dir, "owner.lock", "owner.json"), "utf8"),
      ).branch,
    ).toBe("feat/b");
    await bHandle!.release();
    const c = await pC;
    expect(order).toEqual(["b", "c"]);
    await c.release();
    expect(fs.existsSync(path.join(dir, "owner.lock"))).toBe(false);
    expect(ticketFiles(dir)).toHaveLength(0);
  });

  it("never steals from a live holder however old it is", async () => {
    let clock = 1000;
    const qA = queueFor(dir, 101, {
      now: () => clock,
      isAlive: () => true,
    });
    const a = await qA.acquire({ branch: "feat/a", command: "test" });
    clock = 9_000_000_000;
    const controller = new AbortController();
    let acquired = false;
    const qB = queueFor(dir, 102, {
      now: () => clock,
      isAlive: () => true,
    });
    const pB = qB
      .acquire({
        branch: "feat/b",
        command: "test",
        signal: controller.signal,
      })
      .then((handle) => {
        acquired = true;
        return handle;
      });
    await waitFor(() => ticketFiles(dir).length === 2, "waiting ticket");
    expect(acquired).toBe(false);
    expect(
      JSON.parse(
        fs.readFileSync(path.join(dir, "owner.lock", "owner.json"), "utf8"),
      ).token,
    ).toBe(a.token);
    controller.abort();
    await expect(pB).rejects.toMatchObject({ code: "QUEUE_ABORTED" });
    await a.release();
  });

  it("logs queue position, holder details and acquisition wait", async () => {
    const qA = queueFor(dir, 101, { isAlive: () => true });
    const a = await qA.acquire({ branch: "feat/a", command: "test" });
    const logs: string[] = [];
    const controller = new AbortController();
    const qB = queueFor(dir, 102, {
      isAlive: () => true,
      log: (line: string) => logs.push(line),
    });
    const pB = qB.acquire({
      branch: "feat/b",
      command: "test",
      signal: controller.signal,
    });
    await waitFor(
      () => logs.some((line) => line.includes("waiting at position")),
      "wait log",
    );
    expect(logs.join("\n")).toMatch(
      /waiting at position 1: holder test feat\/a \(pid 101\) for .*; waited .*/,
    );
    controller.abort();
    await expect(pB).rejects.toMatchObject({ code: "QUEUE_ABORTED" });
    await a.release();
    const immediateLogs: string[] = [];
    const qC = queueFor(dir, 103, {
      isAlive: () => false,
      log: (line: string) => immediateLogs.push(line),
    });
    const c = await qC.acquire({ branch: "feat/c", command: "test" });
    expect(immediateLogs.join("\n")).toMatch(
      /acquired for feat\/c into develop after .*s \(pid 103\)/,
    );
    await c.release();
  });

  it("aborts before claiming the owner lock when the signal fires during a retry sleep", async () => {
    const controller = new AbortController();
    let busy = 0;
    const proxyFs = new Proxy(fs, {
      get(target, prop) {
        if (prop === "mkdirSync") {
          return (...args: unknown[]) => {
            if (String(args[0]).endsWith("owner.lock") && busy++ === 0) {
              const err = new Error("busy") as NodeJS.ErrnoException;
              err.code = "EPERM";
              throw err;
            }
            return fs.mkdirSync(
              args[0] as fs.PathLike,
              args[1] as fs.MakeDirectoryOptions | undefined,
            );
          };
        }
        const value = (target as Record<PropertyKey, unknown>)[prop];
        return typeof value === "function"
          ? (value as (...args: unknown[]) => unknown).bind(target)
          : value;
      },
    });
    const q = queueFor(dir, 101, {
      fs: proxyFs,
      isAlive: () => true,
      sleep: async () => {
        await new Promise((resolve) => setImmediate(resolve));
        controller.abort();
      },
    });
    await expect(
      q.acquire({
        branch: "feat/a",
        command: "gate",
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ code: "QUEUE_ABORTED" });
    expect(busy).toBe(1);
    expect(fs.existsSync(path.join(dir, "owner.lock"))).toBe(false);
    expect(ticketFiles(dir)).toHaveLength(0);
  });

  it("removes the waiter's ticket on abort (Ctrl-C while waiting)", async () => {
    const qA = queueFor(dir, 101, { isAlive: () => true });
    const a = await qA.acquire({ branch: "feat/a", command: "test" });
    const controller = new AbortController();
    const qB = queueFor(dir, 102, { isAlive: () => true });
    const pB = qB.acquire({
      branch: "feat/b",
      command: "test",
      signal: controller.signal,
    });
    await waitFor(() => ticketFiles(dir).length === 2, "ticket B");
    controller.abort();
    await expect(pB).rejects.toMatchObject({ code: "QUEUE_ABORTED" });
    expect(ticketFiles(dir)).toHaveLength(1);
    await a.release();
  });

  it("reclaims a dead holder and dead waiter atomically", async () => {
    writeOwnerRecord(dir, record({ pid: 999 }));
    fs.mkdirSync(path.join(dir, "tickets"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "tickets", "0000000000001000-deadbeef.json"),
      JSON.stringify(
        record({
          token: "dead-waiter-token",
          pid: 998,
          branch: "feat/dead-waiter",
        }),
      ),
    );
    const logs: string[] = [];
    const q = queueFor(dir, 101, {
      isAlive: (pid: number) => pid === 101,
      log: (line: string) => logs.push(line),
    });
    const handle = await q.acquire({ branch: "feat/live", command: "test" });
    const quarantine = fs.readdirSync(path.join(dir, "quarantine"));
    expect(quarantine.some((name) => name.startsWith("owner-lock-"))).toBe(
      true,
    );
    expect(quarantine.some((name) => name.startsWith("ticket-"))).toBe(true);
    expect(logs.join("\n")).toMatch(/reclaimed dead queue holder/);
    expect(logs.join("\n")).toMatch(/reclaimed dead queue ticket/);
    await handle.release();
  });

  it("retries the mkdir-to-owner.json window instead of calling it corrupt", async () => {
    fs.mkdirSync(path.join(dir, "owner.lock"), { recursive: true });
    let continued = false;
    const q = queueFor(dir, 101, {
      isAlive: () => true,
      sleep: async () => {
        await new Promise((resolve) => setImmediate(resolve));
        if (!continued) {
          continued = true;
          fs.writeFileSync(
            path.join(dir, "owner.lock", "owner.json"),
            JSON.stringify(
              record({
                pid: 999,
                branch: "feat/other",
                worktree: "/tmp/other",
              }),
            ),
          );
        }
      },
    });
    const controller = new AbortController();
    const p = q.acquire({
      branch: "feat/a",
      command: "test",
      signal: controller.signal,
    });
    await waitFor(() => ticketFiles(dir).length === 1, "waiter ticket");
    controller.abort();
    await expect(p).rejects.toMatchObject({ code: "QUEUE_ABORTED" });
    expect(continued).toBe(true);
  });

  it("fails closed on corrupt owner metadata and on unknown PID liveness", async () => {
    fs.mkdirSync(path.join(dir, "owner.lock"), { recursive: true });
    fs.writeFileSync(path.join(dir, "owner.lock", "owner.json"), "{ not json");
    const q = queueFor(dir);
    await expect(
      q.acquire({ branch: "feat/x", command: "test" }),
    ).rejects.toThrow(/Corrupt lifecycle queue metadata/);
    expect(fs.existsSync(path.join(dir, "owner.lock"))).toBe(true);

    fs.rmSync(path.join(dir, "owner.lock"), { recursive: true, force: true });
    writeOwnerRecord(dir, record());
    const qUnknown = queueFor(dir, 101, {
      isAlive: () => {
        throw new Error("liveness unknown");
      },
    });
    await expect(
      qUnknown.acquire({ branch: "feat/x", command: "test" }),
    ).rejects.toThrow(/Cannot determine whether lifecycle queue PID/);

    fs.rmSync(path.join(dir, "owner.lock"), { recursive: true, force: true });
    fs.mkdirSync(path.join(dir, "owner.lock"), { recursive: true });
    await expect(
      q.acquire({ branch: "feat/x", command: "test" }),
    ).rejects.toThrow(/Corrupt lifecycle queue metadata/);
  });

  it("refuses to release another owner's lock when the token mismatches", async () => {
    const q = queueFor(dir, 101, { isAlive: () => true });
    const handle = await q.acquire({ branch: "feat/a", command: "test" });
    const original = handle.token;
    handle.token = "wrong-token";
    await expect(handle.release()).rejects.toThrow(
      /Refusing to release lifecycle queue/,
    );
    const owner = JSON.parse(
      fs.readFileSync(path.join(dir, "owner.lock", "owner.json"), "utf8"),
    );
    expect(owner.token).toBe(original);
    handle.token = original;
    await handle.release();
  });

  it("fails fast on duplicate branch+base while running and while queued", async () => {
    const q = queueFor(dir, 101, { isAlive: () => true });
    const a = await q.acquire({ branch: "feat/a", command: "test" });
    await expect(
      q.acquire({ branch: "feat/a", command: "test" }),
    ).rejects.toThrow(/already running/);

    const qB = queueFor(dir, 102, { isAlive: () => true });
    const controller = new AbortController();
    const pB = qB.acquire({
      branch: "feat/b",
      command: "test",
      signal: controller.signal,
    });
    await waitFor(() => ticketFiles(dir).length === 2, "ticket B");
    await expect(
      queueFor(dir, 103, { isAlive: () => true }).acquire({
        branch: "feat/b",
        command: "test",
      }),
    ).rejects.toThrow(/already queued/);
    controller.abort();
    await expect(pB).rejects.toMatchObject({ code: "QUEUE_ABORTED" });
    await a.release();
  });

  it("queues gates behind finishes and other gates, and finishes behind gates", async () => {
    const q = queueFor(dir, 101, { isAlive: () => true });
    const finish = await q.acquire({
      branch: "feat/a",
      command: "feature:finish",
    });
    await expect(
      q.acquire({ branch: "feat/a", command: "feature:finish" }),
    ).rejects.toThrow(/already running/);

    const gateWait = queueFor(dir, 102, { isAlive: () => true }).acquire({
      branch: "feat/a",
      command: "gate",
    });
    await waitFor(() => ticketFiles(dir).length === 2, "gate waiter ticket");
    await finish.release();
    const gate = await gateWait;
    expect(gate.token).toBeTruthy();

    const queuedFinish = queueFor(dir, 103, { isAlive: () => true }).acquire({
      branch: "feat/a",
      command: "feature:finish",
    });
    await waitFor(() => ticketFiles(dir).length === 2, "finish waiter ticket");
    await gate.release();
    const nextFinish = await queuedFinish;
    await nextFinish.release();

    const gateHolder = await queueFor(dir, 104, {
      isAlive: () => true,
    }).acquire({ branch: "feat/b", command: "gate" });
    const secondGate = queueFor(dir, 105, { isAlive: () => true }).acquire({
      branch: "feat/b",
      command: "gate",
    });
    await waitFor(() => ticketFiles(dir).length === 2, "second gate ticket");
    await gateHolder.release();
    const second = await secondGate;
    await second.release();
  });

  it("orders same-millisecond tickets deterministically and never admits two", async () => {
    let r = 0;
    const random = () => String.fromCharCode(97 + (r++ % 26));
    const fixedNow = () => 123456;
    const qA = queueFor(dir, 101, {
      now: fixedNow,
      random,
      isAlive: () => true,
    });
    const qB = queueFor(dir, 102, {
      now: fixedNow,
      random,
      isAlive: () => true,
    });
    const qC = queueFor(dir, 103, {
      now: fixedNow,
      random,
      isAlive: () => true,
    });
    const a = await qA.acquire({ branch: "feat/a", command: "test" });
    const order: string[] = [];
    const pB = qB.acquire({ branch: "feat/b", command: "test" }).then((h) => {
      order.push("b");
      return h;
    });
    await waitFor(() => ticketFiles(dir).length === 2, "ticket B");
    const pC = qC.acquire({ branch: "feat/c", command: "test" }).then((h) => {
      order.push("c");
      return h;
    });
    await waitFor(() => ticketFiles(dir).length === 3, "ticket C");
    const names = ticketFiles(dir).sort();
    expect(new Set(names).size).toBe(3);
    await a.release();
    const b = await pB;
    expect(order).toEqual(["b"]);
    await b.release();
    await pC;
    expect(order).toEqual(["b", "c"]);
  });

  it("retries transient Windows fs errors and fails closed when they persist", async () => {
    let failures = 0;
    const proxyFs = new Proxy(fs, {
      get(target, prop) {
        if (prop === "mkdirSync") {
          return (...args: unknown[]) => {
            if (String(args[0]).endsWith("owner.lock") && failures < 2) {
              failures++;
              const err = new Error("busy") as NodeJS.ErrnoException;
              err.code = "EPERM";
              throw err;
            }
            return fs.mkdirSync(
              args[0] as fs.PathLike,
              args[1] as fs.MakeDirectoryOptions | undefined,
            );
          };
        }
        const value = (target as Record<PropertyKey, unknown>)[prop];
        return typeof value === "function"
          ? (value as (...args: unknown[]) => unknown).bind(target)
          : value;
      },
    });
    const q = queueFor(dir, 101, {
      fs: proxyFs,
      isAlive: () => true,
    });
    const handle = await q.acquire({ branch: "feat/a", command: "test" });
    expect(failures).toBe(2);
    await handle.release();

    const deniedFs = new Proxy(fs, {
      get(target, prop) {
        if (prop === "mkdirSync") {
          return (...args: unknown[]) => {
            if (String(args[0]).endsWith("tickets")) {
              const err = new Error("denied") as NodeJS.ErrnoException;
              err.code = "EACCES";
              throw err;
            }
            return fs.mkdirSync(
              args[0] as fs.PathLike,
              args[1] as fs.MakeDirectoryOptions | undefined,
            );
          };
        }
        const value = (target as Record<PropertyKey, unknown>)[prop];
        return typeof value === "function"
          ? (value as (...args: unknown[]) => unknown).bind(target)
          : value;
      },
    });
    const denied = queueFor(dir, 102, {
      fs: deniedFs,
      isAlive: () => true,
    });
    fs.rmSync(path.join(dir, "tickets"), { recursive: true, force: true });
    await expect(
      denied.acquire({ branch: "feat/b", command: "test" }),
    ).rejects.toThrow(/Cannot initialise lifecycle queue/);
    expect(fs.existsSync(path.join(dir, "owner.lock"))).toBe(false);
  });

  it("resolves the same queue directory from main and linked worktrees", () => {
    const root = tempDir("lifecycle-queue-git");
    try {
      const git = (args: string[], cwd = root) =>
        spawnSync("git", args, { cwd, encoding: "utf8", env: ENV });
      expect(git(["init", "-q", "-b", "develop"]).status).toBe(0);
      fs.writeFileSync(path.join(root, "a.txt"), "a");
      expect(git(["add", "."]).status).toBe(0);
      expect(git(["commit", "-q", "-m", "base"]).status).toBe(0);
      const wt = path.join(root, ".wt", "x");
      expect(
        git(["worktree", "add", "-q", "-b", "feat/x", wt, "develop"]).status,
      ).toBe(0);
      const mainQueue = resolveQueueDir(root);
      const linkedQueue = resolveQueueDir(wt);
      expect(linkedQueue).toBe(mainQueue);
      expect(mainQueue).toContain(path.join("flow-lifecycle-queue", "v1"));
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
