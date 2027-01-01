/** @jest-environment node */
/**
 * ADR 0019: harness/lib/waveRunner.js. The runner is the authority for the
 * chain: it marks waves running/failed/done in the manifest, creates the wave
 * worktree, launches a detached OpenCode session and finishes through
 * harness/bin/finish-feature.js. Side effects are injected here so the tests
 * never launch OpenCode or install packages.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const runner = createRequire(__filename)(
  path.join(REPO, "harness/lib/waveRunner.js"),
) as Runner;
const queue = createRequire(__filename)(
  path.join(REPO, "harness/lib/waveQueue.js"),
) as Queue;
const { finishFeature } = createRequire(__filename)(
  path.join(REPO, "harness/lib/finishFeature.js"),
) as {
  finishFeature(opts: {
    repo: string;
    branch: string;
    runTests: (dir: string) => boolean;
    measure: (opts: unknown) => { summary: unknown; commits: number };
    today?: string;
  }): Promise<{ removed: string[]; spec: string }>;
};

interface Wave {
  id: string;
  title: string;
  name: string;
  branch: string;
  spec: string;
  plan: string;
  status: string;
  startedAt?: string;
  completedAt?: string;
  failedAt?: string;
  failedStage?: string;
  error?: string;
  log?: string;
  commit?: string;
  tasks?: string[];
  model?: string | null;
  [key: string]: unknown;
}

interface Manifest {
  base?: string;
  agent?: string;
  model?: string | null;
  waves: Wave[];
}

interface LaunchOptions {
  cwd: string;
  logFile: string;
  env: Record<string, string>;
}

interface Launch {
  bin: string;
  args: string[];
  opts: LaunchOptions;
}

interface RunDeps {
  log?: (line: string) => void;
  commitManifest?: (main: string, message: string) => boolean;
  startFeature?: (
    main: string,
    wave: Wave,
    base: string,
    opts: { noInstall?: boolean },
  ) => void | Promise<void>;
  spawnOpencode?: (
    bin: string,
    args: string[],
    opts: LaunchOptions,
  ) => Promise<number>;
  findOpencode?: () => string;
  checkReviewerModels?: (main: string) => {
    ok: boolean;
    models?: unknown[];
    reason?: string | null;
  };
  finish?: (
    main: string,
    wave: Wave,
    queueToken?: string,
  ) => number | Promise<number>;
}

interface Runner {
  mainCheckout(start: string): string;
  isAlive(pid: number): boolean;
  assertBaseCheckout(main: string, base: string): void;
  commitManifest(main: string, message: string): boolean;
  withLifecycleQueue<T>(
    main: string,
    meta: {
      branch?: string;
      base?: string;
      worktree?: string;
      command?: string;
    },
    fn: (token: string) => T | Promise<T>,
  ): Promise<T>;
  findOpencode(opts?: {
    env?: Record<string, string | undefined>;
    platform?: NodeJS.Platform;
    existsSync?: (file: string) => boolean;
  }): string;
  spawnOpencode(
    bin: string,
    args: string[],
    opts: LaunchOptions,
  ): Promise<number>;
  runNext(opts: {
    main: string;
    dryRun?: boolean;
    maxWaves?: number | null;
    only?: string | null;
    noInstall?: boolean;
    deps?: RunDeps;
    now?: () => string;
  }): Promise<{
    launched: boolean;
    wave?: Wave;
    worktree?: string;
    log?: string;
    pid?: number;
    reason?: string;
    complete?: boolean;
    dryRun?: boolean;
    args?: string[];
  }>;
  runFinish(opts: {
    main: string;
    waveId: string;
    autoNext?: boolean;
    maxWaves?: number | null;
    noInstall?: boolean;
    deps?: RunDeps;
    now?: () => string;
  }): Promise<{
    ok: boolean;
    wave: Wave;
    alreadyDone?: boolean;
    code?: number;
    next?: unknown;
    nextError?: string;
  }>;
}

interface Queue {
  readManifest(repo: string): Manifest;
  writeManifest(repo: string, manifest: Manifest): void;
}

const IDENTITY = {
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.test",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.test",
};
const ENV = { ...process.env, ...IDENTITY };
const savedEnv = { ...process.env };
beforeAll(() => Object.assign(process.env, IDENTITY));
afterAll(() => {
  for (const key of Object.keys(IDENTITY))
    if (savedEnv[key] === undefined) delete process.env[key];
  Object.assign(process.env, savedEnv);
});

let root: string;

function git(cwd: string, args: string[]): string {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", env: ENV });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
}

function write(dir: string, rel: string, text: string): void {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), text);
}

function wave(id: string, status = "pending"): Wave {
  return {
    id,
    title: `Wave ${id}`,
    name: `arch-${id}`,
    branch: `arch-${id}`,
    spec: `specs/${id}/spec.md`,
    plan: `specs/${id}/plan.md`,
    status,
  };
}

function makeManifest(statuses = ["pending", "pending"]): Manifest {
  return {
    base: "develop",
    agent: "flow-wave",
    waves: statuses.map((status, i) => wave(`wave-${i}`, status)),
  };
}

function setupRepo(statuses?: string[]): Manifest {
  root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "wave-runner-")),
  );
  git(root, ["init", "-q", "-b", "develop"]);
  const data = makeManifest(statuses);
  write(
    root,
    "harness/config/waves.json",
    `${JSON.stringify(data, null, 2)}\n`,
  );
  for (const item of data.waves) {
    write(root, item.spec, "# Spec\n");
    write(root, item.plan, "# Plan\n");
  }
  write(root, ".gitignore", ".opencode/worktrees/\ntmp/\n");
  git(root, ["add", "."]);
  git(root, ["commit", "-q", "-m", "base"]);
  return data;
}

/** A repo whose first wave is already running, ready for runFinish. */
function setupRunning(): Manifest {
  return setupRepo(["running", "pending"]);
}

function deps(overrides: RunDeps = {}): {
  deps: RunDeps;
  logs: string[];
  starts: Array<{ main: string; wave: Wave; base: string }>;
  launches: Launch[];
} {
  const logs: string[] = [];
  const starts: Array<{ main: string; wave: Wave; base: string }> = [];
  const launches: Launch[] = [];
  return {
    logs,
    starts,
    launches,
    deps: {
      log: (line) => logs.push(line),
      startFeature: (main, item, base) => {
        starts.push({ main, wave: item, base });
        fs.mkdirSync(path.join(main, ".opencode", "worktrees", item.name), {
          recursive: true,
        });
      },
      spawnOpencode: async (bin, args, opts) => {
        launches.push({ bin, args, opts });
        return 4242;
      },
      findOpencode: () => "opencode",
      checkReviewerModels: () => ({ ok: true, models: [], reason: null }),
      ...overrides,
    },
  };
}

afterEach(() => {
  if (root) {
    try {
      fs.rmSync(root, {
        recursive: true,
        force: true,
        maxRetries: 50,
        retryDelay: 200,
      });
    } catch {
      // Windows can hold a temp dir handle briefly after the child exits.
    }
  }
  root = "";
});

describe("mainCheckout and liveness", () => {
  it("finds the main checkout from the main repo and from a linked worktree", () => {
    setupRepo();
    expect(runner.mainCheckout(root)).toBe(root);
    const wt = path.join(root, ".opencode", "worktrees", "arch-wave-0");
    git(root, ["worktree", "add", "-q", "-b", "arch-wave-0", wt, "develop"]);
    expect(runner.mainCheckout(wt)).toBe(root);
  });

  it("recognises live and dead pids", () => {
    expect(runner.isAlive(process.pid)).toBe(true);
    expect(runner.isAlive(-1)).toBe(false);
    expect(runner.isAlive(2147483646)).toBe(false);
  });
});

describe("lifecycle queue wrapper", () => {
  it("runs under the shared queue, passes a token and releases it", async () => {
    setupRepo();
    const owner = path.join(
      root,
      ".git",
      "flow-lifecycle-queue",
      "v1",
      "owner.lock",
    );
    const result = await runner.withLifecycleQueue(
      root,
      { branch: "feat/a" },
      async (token) => {
        expect(typeof token).toBe("string");
        expect(token.length).toBeGreaterThan(0);
        expect(fs.existsSync(owner)).toBe(true);
        return 7;
      },
    );
    expect(result).toBe(7);
    expect(fs.existsSync(owner)).toBe(false);
  });

  it("releases the queue when the work throws", async () => {
    setupRepo();
    const owner = path.join(
      root,
      ".git",
      "flow-lifecycle-queue",
      "v1",
      "owner.lock",
    );
    await expect(
      runner.withLifecycleQueue(root, { branch: "feat/a" }, async () => {
        expect(fs.existsSync(owner)).toBe(true);
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(fs.existsSync(owner)).toBe(false);
  });
});

describe("findOpencode", () => {
  it("honours FLOW_OPENCODE_BIN", () => {
    expect(
      runner.findOpencode({
        env: { FLOW_OPENCODE_BIN: " C:/tools/opencode.exe " },
      }),
    ).toBe("C:/tools/opencode.exe");
  });

  it("checks the Windows npm global directory and PATH", () => {
    const expected = path.join(
      "C:\\appdata",
      "npm",
      "node_modules",
      "@opencode",
      "cli",
      "bin",
      "opencode.exe",
    );
    expect(
      runner.findOpencode({
        env: { APPDATA: "C:\\appdata", PATH: "" },
        platform: "win32",
        existsSync: (file) => file === expected,
      }),
    ).toBe(expected);

    const bin = fs.mkdtempSync(path.join(os.tmpdir(), "opencode-bin-"));
    try {
      const exe = path.join(bin, "opencode");
      fs.writeFileSync(exe, "");
      expect(
        runner.findOpencode({
          env: { PATH: bin },
          platform: "linux",
          existsSync: fs.existsSync,
        }),
      ).toBe(exe);
    } finally {
      fs.rmSync(bin, { recursive: true, force: true });
    }
  });

  it("fails clearly when OpenCode is not installed", () => {
    expect(() =>
      runner.findOpencode({
        env: { PATH: "" },
        platform: "linux",
        existsSync: () => false,
      }),
    ).toThrow(/OpenCode CLI not found/);
  });
});

describe("spawnOpencode", () => {
  it("starts a detached child and writes its output to the log", async () => {
    setupRepo();
    const logFile = path.join(root, "tmp", "waves", "spawn.log");
    const pid = await runner.spawnOpencode(
      process.execPath,
      ["-e", "process.stdout.write('hello from wave')"],
      { cwd: root, logFile, env: {} },
    );
    expect(pid).toBeGreaterThan(0);
    const deadline = Date.now() + 10000;
    let sawOutput = false;
    while (Date.now() < deadline) {
      if (
        fs.existsSync(logFile) &&
        fs.readFileSync(logFile, "utf8").includes("hello from wave")
      ) {
        sawOutput = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (!sawOutput)
      throw new Error(`log ${logFile} did not receive the child output`);
    // A detached child still alive holds its cwd open on Windows, which makes
    // afterEach's temp-dir cleanup fail with EBUSY; wait for it to exit.
    const exitDeadline = Date.now() + 10000;
    while (Date.now() < exitDeadline) {
      try {
        process.kill(pid, 0);
        await new Promise((resolve) => setTimeout(resolve, 50));
      } catch {
        break;
      }
    }
  });
});

describe("runNext", () => {
  it("dry-runs without touching the manifest or creating a worktree", async () => {
    const data = setupRepo();
    const { deps: d, logs, starts } = deps();
    const result = await runner.runNext({ main: root, dryRun: true, deps: d });
    expect(result).toMatchObject({ launched: false, dryRun: true });
    expect(result.args).toEqual(
      expect.arrayContaining(["run", "--agent", "flow-wave"]),
    );
    expect(logs.join("\n")).toContain("dry run");
    expect(logs.join("\n")).toContain("wave-0");
    expect(starts).toHaveLength(0);
    expect(queue.readManifest(root)).toEqual(data);
    expect(
      fs.existsSync(path.join(root, ".opencode", "worktrees", "arch-wave-0")),
    ).toBe(false);
  });

  it("marks the wave running, creates the worktree and launches a fresh session", async () => {
    setupRepo();
    const { deps: d, logs, starts, launches } = deps();
    const result = await runner.runNext({
      main: root,
      deps: d,
      now: () => "2026-12-17T10:00:00.000Z",
    });

    expect(result).toMatchObject({ launched: true, pid: 4242 });
    expect(starts).toEqual([
      {
        main: root,
        wave: expect.objectContaining({ id: "wave-0" }),
        base: "develop",
      },
    ]);
    expect(launches).toHaveLength(1);
    expect(launches[0].bin).toBe("opencode");
    expect(launches[0].opts).toMatchObject({
      cwd: path.join(root, ".opencode", "worktrees", "arch-wave-0"),
      logFile: path.join(root, "tmp", "waves", "wave-0.log"),
      env: { FLOW_WAVE_ID: "wave-0", FLOW_WAVE_REPO: root },
    });
    expect(launches[0].args).toEqual(
      expect.arrayContaining([
        "run",
        "--agent",
        "flow-wave",
        "--auto",
        "--file",
        "specs/wave-0/plan.md",
      ]),
    );

    const data = queue.readManifest(root);
    expect(data.waves[0]).toMatchObject({
      status: "running",
      startedAt: "2026-12-17T10:00:00.000Z",
      log: "tmp/waves/wave-0.log",
    });
    expect(git(root, ["log", "-1", "--format=%s"])).toBe(
      "chore(waves): start wave-0",
    );
    expect(logs.join("\n")).toContain("started wave-0");
  });

  it("launches a spec-phase entry with the phase kickoff naming its tasks", async () => {
    setupRepo();
    const phase: Wave = {
      ...wave("spec-198-b"),
      title: "Spec 198 Phase B — DMN",
      name: "spec-198-b-dmn",
      branch: "spec-198-b-dmn",
      spec: "specs/wave-0/spec.md",
      plan: "specs/wave-0/plan.md",
      tasks: ["T002", "T003"],
    };
    write(
      root,
      "harness/config/waves.json",
      `${JSON.stringify({ base: "develop", agent: "flow-wave", waves: [phase] }, null, 2)}\n`,
    );
    git(root, ["add", "."]);
    git(root, ["commit", "-q", "-m", "phase"]);
    const { deps: d, launches } = deps();

    const result = await runner.runNext({
      main: root,
      deps: d,
      now: () => "2026-12-17T10:00:00.000Z",
    });

    expect(result).toMatchObject({ launched: true, pid: 4242 });
    expect(launches).toHaveLength(1);
    expect(launches[0].args).toContain(
      "Execute Flow spec phase spec-198-b (Spec 198 Phase B — DMN) in this worktree: tasks T002–T003 only. Follow .opencode/agents/flow-wave.md and the attached plan.",
    );
    expect(queue.readManifest(root).waves[0]).toMatchObject({
      status: "running",
      startedAt: "2026-12-17T10:00:00.000Z",
      log: "tmp/waves/spec-198-b.log",
    });
  });

  it("creates the worktree through the real start-feature script", async () => {
    setupRepo();
    const logs: string[] = [];
    const launches: Launch[] = [];
    const result = await runner.runNext({
      main: root,
      noInstall: true,
      deps: {
        log: (line) => logs.push(line),
        spawnOpencode: async (bin, args, opts) => {
          launches.push({ bin, args, opts });
          return 4321;
        },
        findOpencode: () => "opencode",
        checkReviewerModels: () => ({ ok: true, models: [], reason: null }),
      },
    });
    const worktree = path.join(root, ".opencode", "worktrees", "arch-wave-0");
    expect(result).toMatchObject({ launched: true, pid: 4321, worktree });
    expect(git(worktree, ["branch", "--show-current"])).toBe("arch-wave-0");
    expect(
      fs.existsSync(path.join(worktree, "harness", "config", "waves.json")),
    ).toBe(true);
    expect(launches).toHaveLength(1);
    expect(launches[0].opts.cwd).toBe(worktree);
    expect(launches[0].opts.env).toMatchObject({ FLOW_WAVE_ID: "wave-0" });
    expect(queue.readManifest(root).waves[0]).toMatchObject({
      status: "running",
    });
  });

  it("records a wave run's cost in the wave's spec through the start-feature --spec association", async () => {
    setupRepo();
    await runner.runNext({
      main: root,
      noInstall: true,
      deps: {
        spawnOpencode: async () => 1,
        findOpencode: () => "opencode",
        checkReviewerModels: () => ({ ok: true, models: [], reason: null }),
      },
    });
    const worktree = path.join(root, ".opencode", "worktrees", "arch-wave-0");
    const result = await finishFeature({
      repo: root,
      branch: "arch-wave-0",
      runTests: () => true,
      measure: () => ({
        summary: {
          sessions: 0,
          usd: 0,
          tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
          activeMinutes: 0,
        },
        commits: 0,
      }),
      today: "2026-12-21",
    });
    expect(result.spec).toBe("specs/wave-0");
    expect(
      fs.readFileSync(path.join(root, "specs/wave-0/cost.md"), "utf8"),
    ).toContain("`arch-wave-0`");
    expect(fs.existsSync(worktree)).toBe(true);
  });

  it("passes --max-waves to the launched session and stops when the cap is reached", async () => {
    setupRepo(["done", "pending"]);
    const { deps: d, starts, launches } = deps();
    const capped = await runner.runNext({ main: root, maxWaves: 1, deps: d });
    expect(capped).toMatchObject({ launched: false, reason: "max-waves" });
    expect(starts).toHaveLength(0);
    expect(launches).toHaveLength(0);

    fs.rmSync(root, { recursive: true, force: true });
    setupRepo();
    const second = deps();
    await runner.runNext({ main: root, maxWaves: 3, deps: second.deps });
    expect(second.launches[0].opts.env.FLOW_WAVE_MAX_WAVES).toBe("3");
  });

  it("refuses --only when it is not the next wave", async () => {
    setupRepo();
    const { deps: d, starts } = deps();
    await expect(
      runner.runNext({ main: root, only: "wave-1", deps: d }),
    ).rejects.toThrow(/The next wave is wave-0, not wave-1/);
    expect(starts).toHaveLength(0);
    expect(queue.readManifest(root).waves[0].status).toBe("pending");
  });

  it("fails fast before starting a wave when a reviewer model is unavailable (spec 279)", async () => {
    setupRepo();
    const { deps: d, starts } = deps({
      checkReviewerModels: () => ({
        ok: false,
        reason: "unavailable: openrouter/~z-ai/glm-flash-latest",
      }),
    });
    await expect(runner.runNext({ main: root, deps: d })).rejects.toThrow(
      /reviewer model preflight failed: unavailable: openrouter\/~z-ai\/glm-flash-latest/,
    );
    expect(starts).toHaveLength(0);
    expect(queue.readManifest(root).waves[0].status).toBe("pending");
  });

  it("marks the wave failed and commits the manifest when start-feature fails", async () => {
    setupRepo();
    const { deps: d } = deps({
      startFeature: () => {
        throw new Error("worktree busy");
      },
    });
    await expect(runner.runNext({ main: root, deps: d })).rejects.toThrow(
      /wave-0: start-feature failed: worktree busy/,
    );
    const data = queue.readManifest(root);
    expect(data.waves[0]).toMatchObject({
      status: "failed",
      failedStage: "start-feature",
      error: "worktree busy",
    });
    expect(git(root, ["log", "-1", "--format=%s"])).toBe(
      "chore(waves): fail wave-0",
    );
  });

  it("marks the wave failed when OpenCode cannot be located or launched", async () => {
    setupRepo();
    const missing = deps({
      findOpencode: () => {
        throw new Error("OpenCode CLI not found");
      },
    });
    await expect(
      runner.runNext({ main: root, deps: missing.deps }),
    ).rejects.toThrow(/OpenCode CLI not found/);
    expect(queue.readManifest(root).waves[0]).toMatchObject({
      status: "failed",
      failedStage: "launch",
      error: "OpenCode CLI not found",
    });

    setupRepo();
    const broken = deps({
      spawnOpencode: async () => {
        throw new Error("spawn failed");
      },
    });
    await expect(
      runner.runNext({ main: root, deps: broken.deps }),
    ).rejects.toThrow(/could not start OpenCode: spawn failed/);
    expect(queue.readManifest(root).waves[0]).toMatchObject({
      status: "failed",
      failedStage: "launch",
      error: "spawn failed",
    });
  });
});

describe("commitManifest", () => {
  function installFailingHook(): void {
    const hooks = path.join(root, ".githooks");
    fs.mkdirSync(hooks, { recursive: true });
    fs.writeFileSync(
      path.join(hooks, "pre-commit"),
      "#!/bin/sh\necho hook-rejected >&2\nexit 1\n",
    );
    fs.chmodSync(path.join(hooks, "pre-commit"), 0o755);
    git(root, ["config", "core.hooksPath", ".githooks"]);
  }

  it("unstages the manifest and throws remediation when pre-commit rejects the commit (spec 209)", () => {
    setupRepo();
    installFailingHook();
    const data = queue.readManifest(root);
    data.waves[0].status = "failed";
    queue.writeManifest(root, data);

    expect(() =>
      runner.commitManifest(root, "chore(waves): fail wave-0"),
    ).toThrow(
      /could not commit harness\/config\/waves\.json \(pre-commit rejected it:[\s\S]*unstaged on disk/,
    );
    expect(git(root, ["diff", "--cached", "--name-only"])).toBe("");
    // The manifest change stays on disk for the next attempt.
    expect(queue.readManifest(root).waves[0].status).toBe("failed");
  });

  it("stops runNext before creating the worktree when the start manifest commit is rejected", async () => {
    setupRepo();
    installFailingHook();
    const { deps: d, starts } = deps();
    await expect(runner.runNext({ main: root, deps: d })).rejects.toThrow(
      /could not commit harness\/config\/waves\.json/,
    );
    expect(starts).toHaveLength(0);
    expect(git(root, ["diff", "--cached", "--name-only"])).toBe("");
  });

  it("stops runFinish before reporting done when the complete manifest commit is rejected", async () => {
    setupRunning();
    installFailingHook();
    const { deps: d, starts } = deps({ finish: () => 0 });
    await expect(
      runner.runFinish({ main: root, waveId: "wave-0", deps: d }),
    ).rejects.toThrow(/could not commit harness\/config\/waves\.json/);
    expect(starts).toHaveLength(0);
    expect(git(root, ["diff", "--cached", "--name-only"])).toBe("");
  });
});

describe("runFinish", () => {
  it("refuses a pending wave and treats a done wave as a no-op", async () => {
    setupRepo();
    const { deps: d } = deps();
    await expect(
      runner.runFinish({ main: root, waveId: "wave-0", deps: d }),
    ).rejects.toThrow(/has not started yet/);

    setupRepo(["done", "pending"]);
    const done = await runner.runFinish({
      main: root,
      waveId: "wave-0",
      autoNext: false,
      deps: d,
    });
    expect(done).toMatchObject({ ok: true, alreadyDone: true });
  });

  it("marks a wave done only after finish-feature exits 0", async () => {
    setupRunning();
    const { deps: d, launches, starts } = deps({ finish: () => 0 });
    const result = await runner.runFinish({
      main: root,
      waveId: "wave-0",
      autoNext: false,
      deps: d,
      now: () => "2026-12-17T11:00:00.000Z",
    });

    expect(result.ok).toBe(true);
    expect(starts).toHaveLength(0);
    expect(launches).toHaveLength(0);
    const data = queue.readManifest(root);
    expect(data.waves[0]).toMatchObject({
      status: "done",
      completedAt: "2026-12-17T11:00:00.000Z",
    });
    expect(data.waves[0].commit).toMatch(/^[0-9a-f]{7,}$/);
    expect(git(root, ["log", "-1", "--format=%s"])).toBe(
      "chore(waves): complete wave-0",
    );
  });

  it("starts the next pending wave after a successful finish", async () => {
    setupRunning();
    const { deps: d, launches, starts } = deps({ finish: () => 0 });
    const result = await runner.runFinish({
      main: root,
      waveId: "wave-0",
      deps: d,
    });

    expect(result.ok).toBe(true);
    expect(starts.map((s) => s.wave.id)).toEqual(["wave-1"]);
    expect(launches[0].opts.env.FLOW_WAVE_ID).toBe("wave-1");
    expect(queue.readManifest(root).waves.map((w) => w.status)).toEqual([
      "done",
      "running",
    ]);
  });

  it("stops at --max-waves instead of starting another wave", async () => {
    setupRunning();
    const { deps: d, starts } = deps({ finish: () => 0 });
    const result = await runner.runFinish({
      main: root,
      waveId: "wave-0",
      maxWaves: 1,
      deps: d,
    });
    expect(result.ok).toBe(true);
    expect(result.next).toMatchObject({ launched: false, reason: "max-waves" });
    expect(starts).toHaveLength(0);
  });

  it("marks a wave failed on a non-zero finish and allows a manual retry", async () => {
    setupRunning();
    const failed = deps({ finish: () => 2 });
    const result = await runner.runFinish({
      main: root,
      waveId: "wave-0",
      deps: failed.deps,
    });
    expect(result).toMatchObject({ ok: false, code: 2 });
    expect(queue.readManifest(root).waves[0]).toMatchObject({
      status: "failed",
      failedStage: "finish",
      error: "finish-feature exited with code 2",
    });
    expect(git(root, ["log", "-1", "--format=%s"])).toBe(
      "chore(waves): fail wave-0",
    );

    const retry = deps({ finish: () => 0 });
    const again = await runner.runFinish({
      main: root,
      waveId: "wave-0",
      autoNext: false,
      deps: retry.deps,
    });
    expect(again.ok).toBe(true);
    expect(queue.readManifest(root).waves[0].status).toBe("done");
  });

  it("treats a throwing finish-feature as a failed wave", async () => {
    setupRunning();
    const { deps: d } = deps({
      finish: () => {
        throw new Error("tests failed on develop");
      },
    });
    const result = await runner.runFinish({
      main: root,
      waveId: "wave-0",
      deps: d,
    });
    expect(result.ok).toBe(false);
    expect(queue.readManifest(root).waves[0]).toMatchObject({
      status: "failed",
      failedStage: "finish",
    });
  });

  it("requires the main checkout to be on the base branch", async () => {
    setupRunning();
    git(root, ["switch", "-q", "-c", "other"]);
    const { deps: d } = deps({ finish: () => 0 });
    await expect(
      runner.runFinish({ main: root, waveId: "wave-0", deps: d }),
    ).rejects.toThrow(/is on "other", not "develop"/);
  });
});
