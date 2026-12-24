/**
 * Spec 121 C5: icon picker state persisted extension-wide in
 * context.globalState — recents (MRU, dedupe, cap 24, invalid ids dropped)
 * and the last view (tab + Phosphor weight) per caller context.
 */
import type * as vscode from "vscode";
import {
  ICON_RECENTS_STATE_KEY,
  ICON_VIEWS_STATE_KEY,
  getIconPickerState,
  recordIconPick,
} from "../../services/iconPickerState";

function makeContext(recents?: unknown, views?: unknown) {
  const store = new Map<string, unknown>();
  if (recents !== undefined) store.set(ICON_RECENTS_STATE_KEY, recents);
  if (views !== undefined) store.set(ICON_VIEWS_STATE_KEY, views);
  const context = {
    globalState: {
      get: jest.fn((key: string) => store.get(key)),
      update: jest.fn((key: string, value: unknown) => {
        store.set(key, value);
        return Promise.resolve();
      }),
    },
  } as unknown as vscode.ExtensionContext;
  return { context, store };
}

describe("iconPickerState service", () => {
  it("keys are namespaced under flow.iconPicker.*", () => {
    expect(ICON_RECENTS_STATE_KEY).toBe("flow.iconPicker.recents");
    expect(ICON_VIEWS_STATE_KEY).toBe("flow.iconPicker.views");
  });

  it("returns an empty state when nothing has been stored", () => {
    const { context } = makeContext();
    expect(getIconPickerState(context)).toEqual({ ids: [], views: {} });
  });

  it("sanitizes corrupted stored values", () => {
    const { context } = makeContext(["check", 42, "check", "bogus:set:id"], {
      panels: { tab: "ph", weight: "duotone" },
      toc: { tab: "ph", weight: "bold" },
      default: { tab: "emoji", weight: "bold" },
      quickPrompts: { tab: "codicon", weight: "heavy" },
    });
    expect(getIconPickerState(context)).toEqual({
      ids: ["check"],
      views: { panels: { tab: "ph", weight: "duotone" } },
    });
  });

  it("records a pick: id most-recent-first and the context's view", async () => {
    const { context, store } = makeContext(["check", "ph:rocket"], {
      default: { tab: "all", weight: "regular" },
    });
    const out = await recordIconPick(context, {
      id: "ph:rocket-duotone",
      context: "panels",
      view: { tab: "ph", weight: "duotone" },
    });
    expect(out).toEqual({
      ids: ["ph:rocket-duotone", "check", "ph:rocket"],
      views: {
        default: { tab: "all", weight: "regular" },
        panels: { tab: "ph", weight: "duotone" },
      },
    });
    expect(store.get(ICON_RECENTS_STATE_KEY)).toEqual(out.ids);
    expect(store.get(ICON_VIEWS_STATE_KEY)).toEqual(out.views);
  });

  it("caps recents at 24 entries", async () => {
    const full = Array.from({ length: 24 }, (_, i) => `icon${i}`);
    const { context } = makeContext(full);
    const out = await recordIconPick(context, {
      id: "fa6-solid:house",
      context: "default",
      view: null,
    });
    expect(out.ids).toHaveLength(24);
    expect(out.ids[0]).toBe("fa6-solid:house");
    expect(out.ids).not.toContain("icon23");
  });

  it("a null view records only the recent", async () => {
    const { context } = makeContext([], {
      quickPrompts: { tab: "all", weight: "bold" },
    });
    const out = await recordIconPick(context, {
      id: "check",
      context: "quickPrompts",
      view: null,
    });
    expect(out.views).toEqual({ quickPrompts: { tab: "all", weight: "bold" } });
    expect(context.globalState.update).toHaveBeenCalledTimes(1);
    expect(context.globalState.update).toHaveBeenCalledWith(
      ICON_RECENTS_STATE_KEY,
      ["check"],
    );
  });

  it("writes nothing for an invalid id, unknown context or invalid view", async () => {
    const { context } = makeContext(["check"]);
    const out = await recordIconPick(context, {
      id: "unknownset:thing",
      context: "toc",
      view: { tab: "ph", weight: "heavy" },
    });
    expect(out).toEqual({ ids: ["check"], views: {} });
    expect(context.globalState.update).not.toHaveBeenCalled();
  });

  it("does not rewrite unchanged values", async () => {
    const { context } = makeContext(["check"], {
      panels: { tab: "ph", weight: "bold" },
    });
    await recordIconPick(context, {
      id: "check",
      context: "panels",
      view: { tab: "ph", weight: "bold" },
    });
    expect(context.globalState.update).not.toHaveBeenCalled();
  });
});
