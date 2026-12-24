/**
 * Spec 142, AC 15, 16, 17, 18: queue behaviour that feeds the review.
 *
 * Contract: createExternalUpdateQueue deps gain
 *   apply(markdown, ctx)  where ctx = { baseline: string | null }  (the synced
 *                         content just before the apply = the snapshot)
 *   reviewMerge({ baseline, mine, incoming })  called by queue.reviewMerge()
 *   queue.reviewMerge()   conflict action: hands the three versions to the
 *                         review and clears the conflict bar.
 */
import {
  createExternalUpdateQueue,
  EXTERNAL_UPDATE_IDLE_MS,
} from "../../../webview/core/externalUpdateQueue";

describe("externalUpdateQueue review hand-off", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  function setup(initial: { current: string; lastEdit: number }) {
    const s = { ...initial };
    const apply = jest.fn((md: string, _ctx?: { baseline: string | null }) => {
      s.current = md;
      queue.noteSynced(md);
    });
    const reviewMerge = jest.fn();
    const showConflict = jest.fn();
    const hideConflict = jest.fn();
    const deps = {
      now: () => Date.now(),
      setTimer: (fn: () => void, ms: number) => setTimeout(fn, ms),
      clearTimer: (h: ReturnType<typeof setTimeout>) => clearTimeout(h),
      getCurrent: () => s.current,
      getLastEditTime: () => s.lastEdit,
      apply,
      showConflict,
      hideConflict,
      reviewMerge,
    };
    const queue =
      createExternalUpdateQueue<ReturnType<typeof setTimeout>>(deps);
    return { s, queue, apply, reviewMerge, showConflict, hideConflict };
  }

  it("passes the pre-apply content as the baseline (snapshot) on apply", () => {
    const t = setup({ current: "a", lastEdit: Date.now() - 10_000 });
    t.queue.noteSynced("a");
    t.queue.receive("b");
    expect(t.apply).toHaveBeenCalledWith("b", { baseline: "a" });
  });

  it("passes the baseline when a deferred update applies after idle", () => {
    const t = setup({ current: "a", lastEdit: Date.now() });
    t.queue.noteSynced("a");
    t.queue.receive("b");
    jest.advanceTimersByTime(EXTERNAL_UPDATE_IDLE_MS);
    expect(t.apply).toHaveBeenCalledWith("b", { baseline: "a" });
  });

  it("an echo of the editor's own sync is a no-op: no apply, no review", () => {
    const t = setup({ current: "a", lastEdit: Date.now() - 10_000 });
    t.queue.noteSynced("a");
    t.queue.receive("a");
    expect(t.apply).not.toHaveBeenCalled();
    expect(t.showConflict).not.toHaveBeenCalled();
  });

  it("reviewMerge hands baseline, mine and incoming to the review and clears the bar", () => {
    const t = setup({ current: "a", lastEdit: Date.now() - 10_000 });
    t.queue.noteSynced("a");
    t.s.current = "a mine";
    t.queue.receive("a theirs");
    expect(t.showConflict).toHaveBeenCalled();
    (t.queue as unknown as { reviewMerge(): void }).reviewMerge();
    expect(t.reviewMerge).toHaveBeenCalledWith({
      baseline: "a",
      mine: "a mine",
      incoming: "a theirs",
    });
    expect(t.hideConflict).toHaveBeenCalled();
    expect(t.queue.hasPending()).toBe(false);
  });

  it("reviewMerge without a pending conflict does nothing", () => {
    const t = setup({ current: "a", lastEdit: Date.now() - 10_000 });
    (t.queue as unknown as { reviewMerge(): void }).reviewMerge();
    expect(t.reviewMerge).not.toHaveBeenCalled();
  });

  it("a second external write applies with the first apply's content as baseline", () => {
    const t = setup({ current: "a", lastEdit: Date.now() - 10_000 });
    t.queue.noteSynced("a");
    t.queue.receive("b");
    t.queue.receive("c");
    expect(t.apply).toHaveBeenLastCalledWith("c", { baseline: "b" });
  });
});
