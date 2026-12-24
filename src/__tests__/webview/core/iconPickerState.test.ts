/**
 * Spec 121 C5 — webview side of the picker-state contract: requests once,
 * records each pick (optimistic local update of recents and the caller's
 * view), adopts ICON_PICKER_STATE replies (sanitized).
 */
import { MessageType } from "../../../shared/messageTypes";
import {
  ensureIconPickerStateRequested,
  getIconPickerView,
  getIconRecents,
  recordIconPick,
  resetIconPickerStateForTests,
  subscribeIconPickerState,
} from "../../../webview/core/iconPickerState";

const win = window as unknown as {
  vscode?: { postMessage(msg: Record<string, unknown>): void };
};

function hostReply(ids: unknown, views: unknown = {}): void {
  window.dispatchEvent(
    new MessageEvent("message", {
      data: { type: MessageType.ICON_PICKER_STATE, ids, views },
    }),
  );
}

describe("webview iconPickerState", () => {
  let posted: Record<string, unknown>[];

  beforeEach(() => {
    posted = [];
    win.vscode = { postMessage: (m) => posted.push(m) };
    resetIconPickerStateForTests();
  });

  afterEach(() => {
    delete win.vscode;
  });

  it("requests the state from the host only once", () => {
    ensureIconPickerStateRequested();
    ensureIconPickerStateRequested();
    expect(posted).toEqual([{ type: MessageType.GET_ICON_PICKER_STATE }]);
  });

  it("adopts the host's reply (sanitized) and notifies subscribers", () => {
    const listener = jest.fn();
    subscribeIconPickerState(listener);
    ensureIconPickerStateRequested();
    hostReply(["ph:rocket", "check", "not valid!"], {
      panels: { tab: "ph", weight: "duotone" },
      toc: { tab: "ph", weight: "bold" },
      default: { tab: "ph", weight: "heavy" },
    });
    expect(getIconRecents()).toEqual(["ph:rocket", "check"]);
    expect(getIconPickerView("panels")).toEqual({
      tab: "ph",
      weight: "duotone",
    });
    expect(getIconPickerView("default")).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("records a pick: posts RECORD_ICON_PICK and updates recents + view immediately", () => {
    ensureIconPickerStateRequested();
    hostReply(["check"]);
    posted = [];
    recordIconPick("ph:rocket-duotone", "panels", {
      tab: "ph",
      weight: "duotone",
    });
    expect(posted).toEqual([
      {
        type: MessageType.RECORD_ICON_PICK,
        id: "ph:rocket-duotone",
        context: "panels",
        view: { tab: "ph", weight: "duotone" },
      },
    ]);
    expect(getIconRecents()).toEqual(["ph:rocket-duotone", "check"]);
    expect(getIconPickerView("panels")).toEqual({
      tab: "ph",
      weight: "duotone",
    });
    // Views are per caller context.
    expect(getIconPickerView("frontmatter")).toBeNull();
  });

  it("a null view records only the recent", () => {
    recordIconPick("check", "quickPrompts", null);
    expect(posted).toEqual([
      {
        type: MessageType.RECORD_ICON_PICK,
        id: "check",
        context: "quickPrompts",
        view: null,
      },
    ]);
    expect(getIconPickerView("quickPrompts")).toBeNull();
  });

  it("does not post an invalid id", () => {
    recordIconPick("Not An Id", "default", { tab: "all", weight: "regular" });
    expect(posted).toEqual([]);
    expect(getIconPickerView("default")).toBeNull();
  });

  it("unsubscribe stops notifications", () => {
    const listener = jest.fn();
    const off = subscribeIconPickerState(listener);
    off();
    ensureIconPickerStateRequested();
    hostReply(["check"]);
    expect(listener).not.toHaveBeenCalled();
  });

  it("ignores unrelated messages", () => {
    const listener = jest.fn();
    subscribeIconPickerState(listener);
    window.dispatchEvent(
      new MessageEvent("message", { data: { type: "somethingElse" } }),
    );
    expect(listener).not.toHaveBeenCalled();
  });
});
