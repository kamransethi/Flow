/**
 * Tests for hoverState.ts — shared hover-preview state for link tooltips.
 *
 * All functions mutate/read Window properties; jsdom provides window so no
 * mocking is required. Each test resets window state via clearLinkHoverId()
 * and by replacing dismiss timers.
 */

import {
  setLinkHover,
  clearLinkHoverId,
  getLinkHoverId,
  getLinkHoverRect,
  cancelLinkDismiss,
  scheduleLinkDismiss,
} from "../../webview/core/hoverState";

// Type cast helper to read internal window properties
const hw = () => window as unknown as Record<string, unknown>;

beforeEach(() => {
  // Reset all hover state between tests
  clearLinkHoverId();
  delete hw().__linkHoverRect;
  delete hw().__linkDismissTimer;
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

// ── setLinkHover ──────────────────────────────────────────────────────────────

describe("setLinkHover", () => {
  it("sets the hover id", () => {
    const rect = new DOMRect(10, 20, 100, 40);
    setLinkHover("link-abc", rect);
    expect(getLinkHoverId()).toBe("link-abc");
  });

  it("sets the hover rect", () => {
    const rect = new DOMRect(5, 10, 200, 30);
    setLinkHover("note-xyz", rect);
    expect(getLinkHoverRect()).toBe(rect);
  });

  it("overwrites a previous hover id", () => {
    const rect1 = new DOMRect(0, 0, 100, 20);
    const rect2 = new DOMRect(0, 0, 50, 10);
    setLinkHover("first-link", rect1);
    setLinkHover("second-link", rect2);
    expect(getLinkHoverId()).toBe("second-link");
    expect(getLinkHoverRect()).toBe(rect2);
  });
});

// ── clearLinkHoverId ──────────────────────────────────────────────────────────

describe("clearLinkHoverId", () => {
  it("clears the hover id to null", () => {
    setLinkHover("link-1", new DOMRect());
    clearLinkHoverId();
    expect(getLinkHoverId()).toBeNull();
  });

  it("is safe to call when no hover is set", () => {
    expect(() => clearLinkHoverId()).not.toThrow();
    expect(getLinkHoverId()).toBeNull();
  });
});

// ── getLinkHoverId ────────────────────────────────────────────────────────────

describe("getLinkHoverId", () => {
  it("returns null when nothing is hovered", () => {
    expect(getLinkHoverId()).toBeNull();
  });

  it("returns the current hover id", () => {
    setLinkHover("my-link", new DOMRect());
    expect(getLinkHoverId()).toBe("my-link");
  });
});

// ── getLinkHoverRect ──────────────────────────────────────────────────────────

describe("getLinkHoverRect", () => {
  it("returns undefined when no rect is set", () => {
    expect(getLinkHoverRect()).toBeUndefined();
  });

  it("returns the stored DOMRect", () => {
    const rect = new DOMRect(1, 2, 3, 4);
    setLinkHover("id", rect);
    expect(getLinkHoverRect()).toBe(rect);
  });
});

// ── cancelLinkDismiss ─────────────────────────────────────────────────────────

describe("cancelLinkDismiss", () => {
  it("is safe when no dismiss timer exists", () => {
    expect(() => cancelLinkDismiss()).not.toThrow();
  });

  it("cancels a pending dismiss timer", () => {
    const onDismiss = jest.fn();
    scheduleLinkDismiss(onDismiss, 500);

    cancelLinkDismiss();

    jest.advanceTimersByTime(1000);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("clears the timer reference after cancellation", () => {
    scheduleLinkDismiss(jest.fn(), 500);
    cancelLinkDismiss();
    // Calling cancel again should be a no-op (not throw)
    expect(() => cancelLinkDismiss()).not.toThrow();
  });
});

// ── scheduleLinkDismiss ───────────────────────────────────────────────────────

describe("scheduleLinkDismiss", () => {
  it("calls onDismiss after the delay", () => {
    const onDismiss = jest.fn();
    scheduleLinkDismiss(onDismiss, 300);
    expect(onDismiss).not.toHaveBeenCalled();
    jest.advanceTimersByTime(300);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("uses default delay of 1200ms", () => {
    const onDismiss = jest.fn();
    scheduleLinkDismiss(onDismiss);
    jest.advanceTimersByTime(1199);
    expect(onDismiss).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("clears the timer reference after firing", () => {
    const onDismiss = jest.fn();
    scheduleLinkDismiss(onDismiss, 200);
    jest.advanceTimersByTime(200);
    // Timer reference should now be null — cancel should be safe
    expect(() => cancelLinkDismiss()).not.toThrow();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("can be cancelled after scheduling", () => {
    const onDismiss = jest.fn();
    scheduleLinkDismiss(onDismiss, 500);
    cancelLinkDismiss();
    jest.advanceTimersByTime(1000);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("second call does NOT auto-cancel the first (callers must call cancelLinkDismiss first)", () => {
    // scheduleLinkDismiss overwrites the __linkDismissTimer reference but does NOT
    // clearTimeout on the old timer — callers must call cancelLinkDismiss() manually.
    const first = jest.fn();
    const second = jest.fn();
    cancelLinkDismiss(); // reset any previous state
    scheduleLinkDismiss(first, 500);
    scheduleLinkDismiss(second, 100); // overwrites ref but first timer still runs
    jest.advanceTimersByTime(100);
    expect(second).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(400);
    expect(first).toHaveBeenCalledTimes(1); // first fires independently
  });
});
