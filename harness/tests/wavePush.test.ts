/** @jest-environment node */
/**
 * ADR 0033: chain-next and wave-finish push develop inside their queue lock,
 * only after a successful run; a failed finish/next does not push.
 */
import * as path from "path";
import { createRequire } from "module";

const REPO = path.resolve(__dirname, "../..");
const chain = createRequire(__filename)(
  path.join(REPO, "harness/bin/chain-next.js"),
) as {
  runChainNext(
    mainDir: string,
    opts: {
      dryRun: boolean;
      only: string | null;
      maxWaves: number | null;
      noInstall: boolean;
    },
    deps: Record<string, unknown>,
  ): Promise<number>;
};
const finish = createRequire(__filename)(
  path.join(REPO, "harness/bin/wave-finish.js"),
) as {
  runWaveFinish(
    mainDir: string,
    opts: {
      waveId: string | null;
      autoNext: boolean;
      maxWaves: number | null;
      noInstall: boolean;
    },
    deps: Record<string, unknown>,
  ): Promise<number>;
};

describe("runChainNext push wiring", () => {
  const opts = { dryRun: false, only: null, maxWaves: null, noInstall: false };

  it("pushes develop inside the queue lock after a successful run", async () => {
    const order: string[] = [];
    const code = await chain.runChainNext("/main", opts, {
      withQueueLock: async (
        _main: string,
        meta: { command?: string },
        fn: () => Promise<number>,
      ) => {
        order.push("lock-start");
        expect(meta.command).toBe("wave:next");
        const result = await fn();
        order.push("lock-end");
        return result;
      },
      runNext: async () => order.push("next"),
      push: (main: string, base: string) => order.push(`push:${main}:${base}`),
      baseOf: () => "develop",
    });
    expect(code).toBe(0);
    expect(order).toEqual([
      "lock-start",
      "next",
      "push:/main:develop",
      "lock-end",
    ]);
  });

  it("does not push when runNext fails", async () => {
    const push = jest.fn();
    await expect(
      chain.runChainNext("/main", opts, {
        withQueueLock: async (
          _main: string,
          _meta: unknown,
          fn: () => Promise<number>,
        ) => fn(),
        runNext: async () => {
          throw new Error("launch failed");
        },
        push,
        baseOf: () => "develop",
      }),
    ).rejects.toThrow(/launch failed/);
    expect(push).not.toHaveBeenCalled();
  });

  it("does not push on dry-run", async () => {
    const push = jest.fn();
    const next = jest.fn();
    const code = await chain.runChainNext(
      "/main",
      { ...opts, dryRun: true },
      {
        withQueueLock: async (
          _main: string,
          _meta: unknown,
          fn: () => Promise<number>,
        ) => fn(),
        runNext: next,
        push,
        baseOf: () => "develop",
      },
    );
    expect(code).toBe(0);
    expect(next).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
  });
});

describe("runWaveFinish push wiring", () => {
  const opts = {
    waveId: "wave-0",
    autoNext: false,
    maxWaves: null,
    noInstall: false,
  };
  const resolveWaveId = () => "wave-0";

  it("pushes develop after a successful finish and passes the queue token", async () => {
    const push = jest.fn();
    const runFinish = jest.fn(async () => ({ ok: true, wave: {}, next: null }));
    let metaSeen: Record<string, unknown> | null = null;
    const code = await finish.runWaveFinish("/main", opts, {
      withQueueLock: async (
        _main: string,
        meta: Record<string, unknown>,
        fn: (token: string) => Promise<number>,
      ) => {
        metaSeen = meta;
        return fn("queue-token");
      },
      resolveWaveId,
      runFinish,
      push,
      baseOf: () => "develop",
    });
    expect(code).toBe(0);
    expect(push).toHaveBeenCalledWith("/main", "develop");
    expect(metaSeen).toMatchObject({
      branch: "wave-0",
      base: "develop",
      command: "wave:finish",
    });
    expect(runFinish).toHaveBeenCalledWith(
      expect.objectContaining({ queueToken: "queue-token" }),
    );
  });

  it("does not push when finish reports failure", async () => {
    const push = jest.fn();
    const code = await finish.runWaveFinish("/main", opts, {
      withQueueLock: async (
        _main: string,
        _meta: unknown,
        fn: () => Promise<number>,
      ) => fn(),
      resolveWaveId,
      runFinish: async () => ({ ok: false, wave: {}, code: 1 }),
      push,
      baseOf: () => "develop",
    });
    expect(code).toBe(1);
    expect(push).not.toHaveBeenCalled();
  });

  it("returns 1 when push fails after a successful finish", async () => {
    const code = await finish.runWaveFinish("/main", opts, {
      withQueueLock: async (
        _main: string,
        _meta: unknown,
        fn: () => Promise<number>,
      ) => fn(),
      resolveWaveId,
      runFinish: async () => ({ ok: true, wave: {}, next: null }),
      push: () => {
        throw new Error("push rejected");
      },
      baseOf: () => "develop",
    });
    expect(code).toBe(1);
  });

  it("pushes even when the next wave failed to start, but exits 1", async () => {
    const push = jest.fn();
    const code = await finish.runWaveFinish("/main", opts, {
      withQueueLock: async (
        _main: string,
        _meta: unknown,
        fn: () => Promise<number>,
      ) => fn(),
      resolveWaveId,
      runFinish: async () => ({
        ok: true,
        wave: {},
        next: null,
        nextError: "opencode missing",
      }),
      push,
      baseOf: () => "develop",
    });
    expect(code).toBe(1);
    expect(push).toHaveBeenCalledWith("/main", "develop");
  });
});

const { afterFinish } = createRequire(__filename)(
  path.join(REPO, "harness/bin/finish-feature.js"),
) as {
  afterFinish(opts: {
    mainCheckout: string;
    base: string;
    branch: string;
    removed: string[];
    worktree: string;
    cwd: string;
    noPush: boolean;
    push?: (main: string, base: string) => void;
    log?: (line: string) => void;
    error?: (line: string) => void;
  }): boolean;
};

describe("finish-feature afterFinish push wiring", () => {
  const worktree = path.join("/main", ".opencode", "worktrees", "x");
  const baseOpts = {
    mainCheckout: "/main",
    base: "develop",
    branch: "feat/x",
    removed: ["feat/x"],
    worktree,
    cwd: "/other",
    noPush: false,
  };

  it("pushes the base branch after a successful finish", () => {
    const push = jest.fn();
    const logs: string[] = [];
    expect(
      afterFinish({
        ...baseOpts,
        push,
        log: (line) => logs.push(line),
      }),
    ).toBe(true);
    expect(push).toHaveBeenCalledWith("/main", "develop");
    expect(logs.join("\n")).toContain("Pushed develop to origin.");
  });

  it("prints the leave-worktree hint before a push failure", () => {
    const logs: string[] = [];
    const errors: string[] = [];
    const ok = afterFinish({
      ...baseOpts,
      cwd: path.join(worktree, "sub"),
      push: () => {
        throw new Error("git push failed\nRecovery: git push origin develop");
      },
      log: (line) => logs.push(line),
      error: (line) => errors.push(line),
    });
    expect(ok).toBe(false);
    expect(logs[0]).toContain("Leave it now: cd /main");
    expect(errors[0]).toContain("push failed");
    expect(errors[0]).toContain("git push origin develop");
  });

  it("skips pushing when --no-push is set", () => {
    const push = jest.fn();
    expect(afterFinish({ ...baseOpts, noPush: true, push })).toBe(true);
    expect(push).not.toHaveBeenCalled();
  });
});
