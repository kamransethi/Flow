import {
  describe,
  it,
  expect,
  jest,
  beforeEach,
  afterEach,
} from "@jest/globals";
import {
  computeGraphProgress,
  createThrottle,
  getFlowOutputChannel,
} from "../../../features/flow/statusBar";
import { getOutputChannel } from "../../../core/logger";

// The indexer's progress feeds the Graph status item (flow.status.graph);
// its presentation is tested in src/__tests__/features/flowStatusModel.test.ts.

const BASE_STATE = {
  phase: "idle" as const,
  indexTotal: 0,
  indexDone: 0,
};

// ─── computeGraphProgress ────────────────────────────────────────────────────

describe("computeGraphProgress", () => {
  it("follows the indexer phase and counts", () => {
    expect(
      computeGraphProgress(
        "idle",
        { phase: "indexing", indexDone: 42, indexTotal: 800 },
        0,
      ),
    ).toEqual({
      phase: "indexing",
      indexDone: 42,
      indexTotal: 800,
      docCount: 0,
    });
  });

  it("uses the docCount param for the ready note count", () => {
    expect(
      computeGraphProgress(
        "indexing",
        { phase: "ready", indexDone: 100, indexTotal: 100 },
        348,
      ),
    ).toEqual({
      phase: "ready",
      indexDone: 100,
      indexTotal: 100,
      docCount: 348,
    });
  });

  it("keeps an error until the next activation", () => {
    expect(computeGraphProgress("error", BASE_STATE, 3).phase).toBe("error");
  });

  it("stays disabled", () => {
    expect(computeGraphProgress("disabled", BASE_STATE, 0).phase).toBe(
      "disabled",
    );
  });
});

// ─── createThrottle ──────────────────────────────────────────────────────────

describe("createThrottle", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("first call fires immediately", () => {
    const fn = jest.fn();
    const throttle = createThrottle(fn, 1000);
    throttle.trigger();
    expect(fn).toHaveBeenCalledTimes(1);
    throttle.dispose();
  });

  it("second call within interval is deferred, not fired immediately", () => {
    const fn = jest.fn();
    const throttle = createThrottle(fn, 1000);
    throttle.trigger(); // fires immediately (t=0)
    throttle.trigger(); // deferred (t=0, within window)
    expect(fn).toHaveBeenCalledTimes(1);
    throttle.dispose();
  });

  it("deferred call fires after interval elapses", () => {
    const fn = jest.fn();
    const throttle = createThrottle(fn, 1000);
    throttle.trigger(); // fires immediately
    throttle.trigger(); // deferred
    jest.advanceTimersByTime(1001);
    expect(fn).toHaveBeenCalledTimes(2);
    throttle.dispose();
  });

  it("dispose clears pending timeout — no call after dispose", () => {
    const fn = jest.fn();
    const throttle = createThrottle(fn, 1000);
    throttle.trigger(); // fires immediately
    throttle.trigger(); // deferred
    throttle.dispose();
    jest.advanceTimersByTime(1001);
    expect(fn).toHaveBeenCalledTimes(1); // only the immediate call
  });

  it("burst of many calls produces at most 2 executions (immediate + 1 deferred)", () => {
    const fn = jest.fn();
    const throttle = createThrottle(fn, 1000);
    for (let i = 0; i < 10; i++) {
      throttle.trigger();
    }
    expect(fn).toHaveBeenCalledTimes(1); // immediate only so far
    jest.advanceTimersByTime(1001);
    expect(fn).toHaveBeenCalledTimes(2); // + 1 deferred
    throttle.dispose();
  });

  it("allows immediate fire again after interval has fully elapsed", () => {
    const fn = jest.fn();
    const throttle = createThrottle(fn, 1000);
    throttle.trigger();
    jest.advanceTimersByTime(1001);
    throttle.trigger(); // should fire immediately (window elapsed)
    expect(fn).toHaveBeenCalledTimes(2);
    throttle.dispose();
  });
});

// ─── getFlowOutputChannel ────────────────────────────────────────────────────

describe("getFlowOutputChannel", () => {
  it("returns the shared logger channel, not a second Flow channel", () => {
    expect(getFlowOutputChannel()).toBe(getOutputChannel());
  });
});
