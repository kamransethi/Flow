import {
  createExternalUpdateQueue,
  decideExternalUpdate,
  EXTERNAL_UPDATE_IDLE_MS,
} from "../../../webview/core/externalUpdateQueue";

describe("decideExternalUpdate", () => {
  const base = {
    incoming: "disk",
    current: "synced",
    baseline: "synced",
    msSinceLastEdit: 5000,
  };

  it("is a no-op when the editor already shows the incoming content", () => {
    expect(
      decideExternalUpdate({ ...base, current: "disk", msSinceLastEdit: 0 }),
    ).toBe("noop");
  });

  it("defers while the user typed within the idle window", () => {
    expect(decideExternalUpdate({ ...base, msSinceLastEdit: 100 })).toBe(
      "defer",
    );
  });

  it("applies once idle when the editor has not diverged from the last sync", () => {
    expect(decideExternalUpdate(base)).toBe("apply");
    expect(
      decideExternalUpdate({
        ...base,
        msSinceLastEdit: EXTERNAL_UPDATE_IDLE_MS,
      }),
    ).toBe("apply");
  });

  it("applies when nothing was synced yet", () => {
    expect(decideExternalUpdate({ ...base, baseline: null })).toBe("apply");
  });

  it("reports a conflict when local edits differ from both sync and disk", () => {
    expect(decideExternalUpdate({ ...base, current: "mine" })).toBe("conflict");
  });
});

describe("createExternalUpdateQueue", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  function setup(initial: { current: string; lastEdit: number }) {
    const s = { ...initial };
    const apply = jest.fn((md: string) => {
      s.current = md;
      queue.noteSynced(md);
    });
    const showConflict = jest.fn();
    const hideConflict = jest.fn();
    const queue = createExternalUpdateQueue({
      now: () => Date.now(),
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (h) => clearTimeout(h),
      getCurrent: () => s.current,
      getLastEditTime: () => s.lastEdit,
      apply,
      showConflict,
      hideConflict,
    });
    return { s, queue, apply, showConflict, hideConflict };
  }

  it("does not serialize the editor when incoming equals the last synced content", () => {
    const getCurrent = jest.fn(() => "a");
    const apply = jest.fn();
    const showConflict = jest.fn();
    const queue = createExternalUpdateQueue({
      now: () => Date.now(),
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (h) => clearTimeout(h),
      getCurrent,
      getLastEditTime: () => 0,
      apply,
      showConflict,
      hideConflict: jest.fn(),
    });
    queue.noteSynced("a");
    queue.receive("a");
    expect(getCurrent).not.toHaveBeenCalled();
    expect(apply).not.toHaveBeenCalled();
    expect(showConflict).not.toHaveBeenCalled();
    expect(queue.hasPending()).toBe(false);
  });

  it("skips a re-sent copy of the raw host content the baseline came from", () => {
    let current = "serialized";
    const getCurrent = jest.fn(() => current);
    const apply = jest.fn();
    const queue = createExternalUpdateQueue({
      now: () => Date.now(),
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (h) => clearTimeout(h),
      getCurrent,
      getLastEditTime: () => 0,
      apply,
      showConflict: jest.fn(),
      hideConflict: jest.fn(),
    });
    // Loaded from raw "raw"; the editor serializes it as "serialized".
    queue.noteSynced("serialized", "raw");
    queue.receive("raw");
    expect(getCurrent).not.toHaveBeenCalled();
    expect(apply).not.toHaveBeenCalled();
    // After the webview sends its own content, the old raw no longer matches.
    current = "mine";
    queue.noteSynced("mine");
    queue.receive("raw");
    expect(apply).toHaveBeenCalledWith("raw", expect.anything());
  });

  it("applies immediately when the user is idle", () => {
    const t = setup({ current: "a", lastEdit: Date.now() - 10_000 });
    t.queue.noteSynced("a");
    t.queue.receive("b");
    expect(t.apply).toHaveBeenCalledWith("b", { baseline: "a" });
    expect(t.queue.hasPending()).toBe(false);
  });

  it("keeps the latest pending update and applies it after the user goes idle", () => {
    const t = setup({ current: "a", lastEdit: Date.now() });
    t.queue.noteSynced("a");
    t.queue.receive("b");
    t.queue.receive("c");
    expect(t.apply).not.toHaveBeenCalled();
    expect(t.queue.hasPending()).toBe(true);

    jest.advanceTimersByTime(EXTERNAL_UPDATE_IDLE_MS);
    expect(t.apply).toHaveBeenCalledTimes(1);
    expect(t.apply).toHaveBeenCalledWith("c", { baseline: "a" });
    expect(t.queue.hasPending()).toBe(false);
    expect(t.showConflict).not.toHaveBeenCalled();
  });

  it("re-waits when the user keeps typing", () => {
    const t = setup({ current: "a", lastEdit: Date.now() });
    t.queue.noteSynced("a");
    t.queue.receive("b");
    jest.advanceTimersByTime(1500);
    t.s.lastEdit = Date.now(); // typed again; content unchanged for the test
    jest.advanceTimersByTime(600);
    expect(t.apply).not.toHaveBeenCalled();
    jest.advanceTimersByTime(EXTERNAL_UPDATE_IDLE_MS);
    expect(t.apply).toHaveBeenCalledWith("b", { baseline: "a" });
  });

  it("shows the conflict bar instead of applying when local edits diverge", () => {
    const t = setup({ current: "a", lastEdit: Date.now() });
    t.queue.noteSynced("a");
    t.queue.receive("disk");
    t.s.current = "a + mine";
    jest.advanceTimersByTime(EXTERNAL_UPDATE_IDLE_MS);
    expect(t.apply).not.toHaveBeenCalled();
    expect(t.showConflict).toHaveBeenCalledTimes(1);
    expect(t.queue.hasPending()).toBe(true);
  });

  it("uses the sync baseline at arrival, so edits sent after arrival still conflict", () => {
    const t = setup({ current: "a", lastEdit: Date.now() });
    t.queue.noteSynced("a");
    t.queue.receive("disk");
    // User keeps typing; the debounced EDIT syncs it after the disk change arrived.
    t.s.current = "a + mine";
    t.queue.noteSynced("a + mine");
    jest.advanceTimersByTime(EXTERNAL_UPDATE_IDLE_MS);
    expect(t.apply).not.toHaveBeenCalled();
    expect(t.showConflict).toHaveBeenCalled();
  });

  it("reload applies the pending content and hides the bar", () => {
    const t = setup({ current: "mine", lastEdit: Date.now() - 10_000 });
    t.queue.noteSynced("a");
    t.queue.receive("disk");
    expect(t.showConflict).toHaveBeenCalled();
    t.queue.reload();
    // Reload / Take theirs is the user's choice: no review (null baseline).
    expect(t.apply).toHaveBeenCalledWith("disk", { baseline: null });
    expect(t.hideConflict).toHaveBeenCalled();
    expect(t.queue.hasPending()).toBe(false);
  });

  it("keep mine drops the pending content without applying", () => {
    const t = setup({ current: "mine", lastEdit: Date.now() - 10_000 });
    t.queue.noteSynced("a");
    t.queue.receive("disk");
    t.queue.keepMine();
    expect(t.apply).not.toHaveBeenCalled();
    expect(t.hideConflict).toHaveBeenCalled();
    expect(t.queue.hasPending()).toBe(false);
    t.queue.reload();
    expect(t.apply).not.toHaveBeenCalled();
  });

  it("clears a pending update that the editor already matches", () => {
    const t = setup({ current: "a", lastEdit: Date.now() });
    t.queue.noteSynced("a");
    t.queue.receive("b");
    t.s.current = "b";
    jest.advanceTimersByTime(EXTERNAL_UPDATE_IDLE_MS);
    expect(t.apply).not.toHaveBeenCalled();
    expect(t.queue.hasPending()).toBe(false);
    expect(t.hideConflict).toHaveBeenCalled();
  });

  it("dispose cancels the idle timer", () => {
    const t = setup({ current: "a", lastEdit: Date.now() });
    t.queue.noteSynced("a");
    t.queue.receive("b");
    t.queue.dispose();
    jest.advanceTimersByTime(EXTERNAL_UPDATE_IDLE_MS * 2);
    expect(t.apply).not.toHaveBeenCalled();
  });
});
