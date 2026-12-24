/**
 * Tests for debounce.ts — debounce and rafThrottle utilities.
 *
 * Uses jest fake timers to control setTimeout and requestAnimationFrame.
 */

import { debounce, rafThrottle } from "../../../webview/utils/debounce";

// ── debounce ──────────────────────────────────────────────────────────────────

describe("debounce", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("does not call fn immediately", () => {
    const fn = jest.fn();
    const debounced = debounce(fn, 100);
    debounced();
    expect(fn).not.toHaveBeenCalled();
  });

  it("calls fn after the delay elapses", () => {
    const fn = jest.fn();
    const debounced = debounce(fn, 200);
    debounced();
    jest.advanceTimersByTime(200);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("resets the timer on repeated calls", () => {
    const fn = jest.fn();
    const debounced = debounce(fn, 300);
    debounced();
    jest.advanceTimersByTime(150);
    debounced(); // reset
    jest.advanceTimersByTime(150); // only 150ms since last call
    expect(fn).not.toHaveBeenCalled();
    jest.advanceTimersByTime(150); // now 300ms since last call
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("fires only once after multiple rapid calls", () => {
    const fn = jest.fn();
    const debounced = debounce(fn, 100);
    for (let i = 0; i < 10; i++) {
      debounced();
      jest.advanceTimersByTime(10);
    }
    jest.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("can be called again after the first firing", () => {
    const fn = jest.fn();
    const debounced = debounce(fn, 100);
    debounced();
    jest.advanceTimersByTime(100);
    debounced();
    jest.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  describe("cancel()", () => {
    it("prevents the pending call from firing", () => {
      const fn = jest.fn();
      const debounced = debounce(fn, 200);
      debounced();
      debounced.cancel();
      jest.advanceTimersByTime(500);
      expect(fn).not.toHaveBeenCalled();
    });

    it("is safe to call when nothing is pending", () => {
      const fn = jest.fn();
      const debounced = debounce(fn, 100);
      expect(() => debounced.cancel()).not.toThrow();
    });

    it("clears the timer so a subsequent call starts fresh", () => {
      const fn = jest.fn();
      const debounced = debounce(fn, 100);
      debounced();
      debounced.cancel();
      debounced();
      jest.advanceTimersByTime(100);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it("can be cancelled after firing without error", () => {
      const fn = jest.fn();
      const debounced = debounce(fn, 50);
      debounced();
      jest.advanceTimersByTime(50);
      expect(fn).toHaveBeenCalledTimes(1);
      expect(() => debounced.cancel()).not.toThrow();
    });
  });
});

// ── rafThrottle ───────────────────────────────────────────────────────────────

describe("rafThrottle", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("does not call fn synchronously", () => {
    const fn = jest.fn();
    const throttled = rafThrottle(fn);
    throttled();
    expect(fn).not.toHaveBeenCalled();
  });

  it("calls fn on the next animation frame", () => {
    const fn = jest.fn();
    const throttled = rafThrottle(fn);
    throttled();
    jest.runAllTimers();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("only fires once for multiple rapid calls (coalescing)", () => {
    const fn = jest.fn();
    const throttled = rafThrottle(fn);
    throttled();
    throttled();
    throttled();
    jest.runAllTimers();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("can fire again after the first frame completes", () => {
    const fn = jest.fn();
    const throttled = rafThrottle(fn);
    throttled();
    jest.runAllTimers();
    throttled();
    jest.runAllTimers();
    expect(fn).toHaveBeenCalledTimes(2);
  });

  describe("cancel()", () => {
    it("prevents the pending RAF from firing", () => {
      const fn = jest.fn();
      const throttled = rafThrottle(fn);
      throttled();
      throttled.cancel();
      jest.runAllTimers();
      expect(fn).not.toHaveBeenCalled();
    });

    it("is safe to call when nothing is pending", () => {
      const fn = jest.fn();
      const throttled = rafThrottle(fn);
      expect(() => throttled.cancel()).not.toThrow();
    });

    it("allows a fresh call after cancellation", () => {
      const fn = jest.fn();
      const throttled = rafThrottle(fn);
      throttled();
      throttled.cancel();
      throttled();
      jest.runAllTimers();
      expect(fn).toHaveBeenCalledTimes(1);
    });
  });
});
