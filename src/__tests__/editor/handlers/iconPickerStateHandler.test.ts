/**
 * Spec 121 C5: GET_ICON_PICKER_STATE / RECORD_ICON_PICK both reply
 * ICON_PICKER_STATE { ids, views }.
 */
import type * as vscode from "vscode";
import { MessageType } from "../../../shared/messageTypes";
import {
  handleGetIconPickerState,
  handleRecordIconPick,
  registerIconPickerStateHandlers,
} from "../../../editor/handlers/iconPickerStateHandler";
import {
  ICON_RECENTS_STATE_KEY,
  ICON_VIEWS_STATE_KEY,
} from "../../../services/iconPickerState";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

function makeExtensionContext(recents?: string[], views?: unknown) {
  const store = new Map<string, unknown>();
  if (recents) store.set(ICON_RECENTS_STATE_KEY, recents);
  if (views !== undefined) store.set(ICON_VIEWS_STATE_KEY, views);
  return {
    globalState: {
      get: (key: string) => store.get(key),
      update: (key: string, value: unknown) => {
        store.set(key, value);
        return Promise.resolve();
      },
    },
  } as unknown as vscode.ExtensionContext;
}

describe("iconPickerStateHandler", () => {
  it("replies to GET_ICON_PICKER_STATE with the stored, sanitized state", async () => {
    const ctx = buildTestContext();
    await handleGetIconPickerState(
      { type: MessageType.GET_ICON_PICKER_STATE },
      ctx,
      makeExtensionContext(["check", "ph:rocket"], {
        panels: { tab: "ph", weight: "duotone" },
        nope: { tab: "ph", weight: "bold" },
      }),
    );
    expect(ctx.sent).toEqual([
      {
        type: MessageType.ICON_PICKER_STATE,
        ids: ["check", "ph:rocket"],
        views: { panels: { tab: "ph", weight: "duotone" } },
      },
    ]);
  });

  it("records the pick and replies with the updated state", async () => {
    const ctx = buildTestContext();
    const ext = makeExtensionContext(["check"]);
    await handleRecordIconPick(
      {
        type: MessageType.RECORD_ICON_PICK,
        id: "ph:rocket-duotone",
        context: "panels",
        view: { tab: "ph", weight: "duotone" },
      },
      ctx,
      ext,
    );
    const expected = {
      type: MessageType.ICON_PICKER_STATE,
      ids: ["ph:rocket-duotone", "check"],
      views: { panels: { tab: "ph", weight: "duotone" } },
    };
    expect(ctx.sent).toEqual([expected]);
    // Persisted: a later GET sees it.
    const ctx2 = buildTestContext();
    await handleGetIconPickerState(
      { type: MessageType.GET_ICON_PICKER_STATE },
      ctx2,
      ext,
    );
    expect(ctx2.sent).toEqual([expected]);
  });

  it("ignores malformed fields but still replies with the current state", async () => {
    const ctx = buildTestContext();
    await handleRecordIconPick(
      {
        type: MessageType.RECORD_ICON_PICK,
        id: 7,
        context: "toc",
        view: { tab: "emoji", weight: "bold" },
      },
      ctx,
      makeExtensionContext(["check"]),
    );
    expect(ctx.sent).toEqual([
      { type: MessageType.ICON_PICKER_STATE, ids: ["check"], views: {} },
    ]);
  });

  it("registers both message types", async () => {
    const router = makeRouter();
    registerIconPickerStateHandlers(
      router as never,
      makeExtensionContext(["x"]),
    );
    expect(router.handlers.has(MessageType.GET_ICON_PICKER_STATE)).toBe(true);
    expect(router.handlers.has(MessageType.RECORD_ICON_PICK)).toBe(true);
    const ctx = buildTestContext();
    await router.dispatch(
      MessageType.GET_ICON_PICKER_STATE,
      { type: MessageType.GET_ICON_PICKER_STATE },
      ctx,
    );
    expect(ctx.sent).toEqual([
      { type: MessageType.ICON_PICKER_STATE, ids: ["x"], views: {} },
    ]);
  });
});
