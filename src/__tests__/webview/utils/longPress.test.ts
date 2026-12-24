import { createLongPress } from "../../../webview/utils/longPress";

describe("createLongPress", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("fires after the delay and flags the trailing click as consumed", () => {
    const cb = jest.fn();
    const lp = createLongPress(cb, 500);
    lp.start();
    jest.advanceTimersByTime(499);
    expect(cb).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(lp.consumeFired()).toBe(true);
    expect(lp.consumeFired()).toBe(false);
  });

  it("does not fire on a short press", () => {
    const cb = jest.fn();
    const lp = createLongPress(cb, 500);
    lp.start();
    jest.advanceTimersByTime(200);
    lp.cancel();
    jest.advanceTimersByTime(1000);
    expect(cb).not.toHaveBeenCalled();
    expect(lp.consumeFired()).toBe(false);
  });

  it("resets the fired flag on a new press", () => {
    const lp = createLongPress(jest.fn(), 100);
    lp.start();
    jest.advanceTimersByTime(100);
    lp.start();
    expect(lp.consumeFired()).toBe(false);
  });
});
