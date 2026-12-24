import * as vscode from "vscode";
import { plugin } from "../../../editor/handlers/editSaveHandler";
import { MessageType } from "../../../shared/messageTypes";
import type { HostPluginContext } from "../../../editor/hostPlugin";
import type { MessageRouter } from "../../../editor/messageRouter";
import {
  getSelectedText,
  getSelectionRange,
  getReadyWebview,
  setPendingScrollAnchor,
  setSelectedText,
  setSelectionRange,
  clearWebviewReady,
} from "../../../core/activeWebview";
import { foamIntegration } from "../../../features/flow/foamIntegration";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

// Fake DocumentSync: runs the enqueued task immediately and remembers its
// promise so a test can wait for work the handler fires with `void`.
function makeSync() {
  let lastRun: Promise<unknown> = Promise.resolve();
  return {
    enqueueEdit: jest.fn((_key: string, task: () => Promise<unknown>) => {
      lastRun = Promise.resolve(task());
      return lastRun;
    }),
    applyEdit: jest.fn(async () => true),
    markDirty: jest.fn(async () => true),
    updateWebview: jest.fn(async () => undefined),
    settled: () => lastRun,
  };
}

function setup(settings: object = { zoom: 1 }) {
  const sync = makeSync();
  const router = makeRouter();
  const hostCtx = {
    sync,
    getWebviewSettings: () => settings,
  } as unknown as HostPluginContext;
  plugin.register(router as unknown as MessageRouter, hostCtx);

  const ctx = buildTestContext();
  const save = jest.fn(async () => true);
  (ctx.document as unknown as { save: typeof save }).save = save;

  return { sync, router, ctx, save };
}

describe("editSaveHandler", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setSelectedText("");
    setSelectionRange(undefined);
  });

  describe("EDIT", () => {
    it("queues an edit that applies the new content to the document", async () => {
      const { sync, router, ctx } = setup();

      await router.dispatch(MessageType.EDIT, { content: "# New" }, ctx);
      await sync.settled();

      expect(sync.enqueueEdit).toHaveBeenCalledWith(
        ctx.document.uri.toString(),
        expect.any(Function),
      );
      expect(sync.applyEdit).toHaveBeenCalledWith("# New", ctx.document);
    });
  });

  describe("SAVE_BLOCKED (spec 135 AC6)", () => {
    it("queues markDirty so closing the tab still prompts", async () => {
      const { sync, router, ctx } = setup();

      await router.dispatch(
        MessageType.SAVE_BLOCKED,
        { blockType: "heading" },
        ctx,
      );
      await sync.settled();

      expect(sync.enqueueEdit).toHaveBeenCalledWith(
        ctx.document.uri.toString(),
        expect.any(Function),
      );
      expect(sync.markDirty).toHaveBeenCalledWith(ctx.document);
      expect(sync.applyEdit).not.toHaveBeenCalled();
      expect(ctx.document.save).not.toHaveBeenCalled();
    });
  });

  describe("SAVE", () => {
    it("saves the document, posts SAVED and shows a status message", async () => {
      const { sync, router, ctx, save } = setup();

      await router.dispatch(MessageType.SAVE, {}, ctx);
      await sync.settled();

      expect(save).toHaveBeenCalled();
      expect(ctx.sent).toEqual([{ type: MessageType.SAVED }]);
      expect(vscode.window.setStatusBarMessage).toHaveBeenCalledWith(
        "$(check) Markdown saved",
        3000,
      );
    });

    it("still posts SAVED but shows no status when nothing was written", async () => {
      const { sync, router, ctx, save } = setup();
      save.mockResolvedValue(false);

      await router.dispatch(MessageType.SAVE, {}, ctx);
      await sync.settled();

      expect(ctx.sent).toEqual([{ type: MessageType.SAVED }]);
      expect(vscode.window.setStatusBarMessage).not.toHaveBeenCalled();
    });

    it("shows an error and posts nothing when save fails", async () => {
      const { sync, router, ctx, save } = setup();
      save.mockRejectedValue(new Error("disk full"));
      jest.spyOn(console, "error").mockImplementation(() => undefined);

      await router.dispatch(MessageType.SAVE, {}, ctx);
      await sync.settled();

      expect(ctx.sent).toEqual([]);
      expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
        expect.stringContaining("Save failed: disk full"),
      );
    });
  });

  describe("SAVE_AND_EDIT", () => {
    it("applies content, saves, and echoes the requestId in SAVED", async () => {
      const { sync, router, ctx, save } = setup();

      await router.dispatch(
        MessageType.SAVE_AND_EDIT,
        { content: "# Body", requestId: "req-1" },
        ctx,
      );
      await sync.settled();

      expect(sync.applyEdit).toHaveBeenCalledWith("# Body", ctx.document);
      expect(save).toHaveBeenCalled();
      expect(ctx.sent).toEqual([
        { type: MessageType.SAVED, requestId: "req-1" },
      ]);
      expect(vscode.window.setStatusBarMessage).toHaveBeenCalledWith(
        "$(check) Markdown saved",
        3000,
      );
    });

    it("falls back to save-unknown when requestId is missing or blank", async () => {
      const { sync, router, ctx } = setup();

      await router.dispatch(
        MessageType.SAVE_AND_EDIT,
        { content: "x", requestId: "   " },
        ctx,
      );
      await sync.settled();

      expect(ctx.sent).toEqual([
        { type: MessageType.SAVED, requestId: "save-unknown" },
      ]);
    });

    it("reports already-saved when the document had no changes", async () => {
      const { sync, router, ctx, save } = setup();
      save.mockResolvedValue(false);

      await router.dispatch(
        MessageType.SAVE_AND_EDIT,
        { content: "x", requestId: "r" },
        ctx,
      );
      await sync.settled();

      expect(ctx.sent).toEqual([{ type: MessageType.SAVED, requestId: "r" }]);
      expect(vscode.window.setStatusBarMessage).toHaveBeenCalledWith(
        "$(circle-slash) Markdown already saved",
        2000,
      );
    });

    it("shows an error and sends no SAVED when applying the edit fails", async () => {
      const { sync, router, ctx } = setup();
      sync.applyEdit.mockRejectedValue(new Error("conflict"));
      jest.spyOn(console, "error").mockImplementation(() => undefined);

      await router.dispatch(
        MessageType.SAVE_AND_EDIT,
        { content: "x", requestId: "r" },
        ctx,
      );
      await sync.settled();

      expect(ctx.sent).toEqual([]);
      expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
        expect.stringContaining("Save failed: conflict"),
      );
    });

    it("does not save or send SAVED when applyEdit reports failure", async () => {
      const { sync, router, ctx, save } = setup();
      sync.applyEdit.mockResolvedValue(false);

      await router.dispatch(
        MessageType.SAVE_AND_EDIT,
        { content: "x", requestId: "r" },
        ctx,
      );
      await sync.settled();

      expect(save).not.toHaveBeenCalled();
      expect(ctx.sent).toEqual([]);
      expect(sync.markDirty).toHaveBeenCalledWith(ctx.document);
    });
  });

  describe("READY", () => {
    beforeEach(() => {
      jest
        .spyOn(foamIntegration, "getNoteIndexPayload")
        .mockReturnValue({ notes: [], documentPath: "test.md" });
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it("force-resyncs content, then sends SETTINGS_UPDATE and NOTE_INDEX", async () => {
      const { sync, router, ctx } = setup({ zoom: 2 });

      await router.dispatch(MessageType.READY, {}, ctx);

      expect(sync.updateWebview).toHaveBeenCalledWith(
        ctx.document,
        ctx.webview,
        true,
      );
      expect(ctx.sent).toEqual([
        { type: MessageType.SETTINGS_UPDATE, zoom: 2 },
        { type: MessageType.NOTE_INDEX, notes: [], documentPath: "test.md" },
      ]);
      clearWebviewReady(ctx.document.uri);
    });

    it("registers the webview as ready for its document", async () => {
      const { router, ctx } = setup();

      await router.dispatch(MessageType.READY, {}, ctx);

      expect(getReadyWebview(ctx.document.uri)).toBe(ctx.webview);
      clearWebviewReady(ctx.document.uri);
    });

    it("sends SCROLL_TO_ANCHOR once when an anchor is pending", async () => {
      const { router, ctx } = setup();
      setPendingScrollAnchor(ctx.document.uri, "my-heading");

      await router.dispatch(MessageType.READY, {}, ctx);
      await router.dispatch(MessageType.READY, {}, ctx);

      const scrolls = ctx.sent.filter(
        (m) => (m as { type: string }).type === MessageType.SCROLL_TO_ANCHOR,
      );
      expect(scrolls).toEqual([
        { type: MessageType.SCROLL_TO_ANCHOR, slug: "my-heading" },
      ]);
      clearWebviewReady(ctx.document.uri);
    });
  });

  describe("OUTLINE_UPDATED", () => {
    it("is a no-op", async () => {
      const { sync, router, ctx } = setup();

      await router.dispatch(MessageType.OUTLINE_UPDATED, {}, ctx);

      expect(ctx.sent).toEqual([]);
      expect(sync.enqueueEdit).not.toHaveBeenCalled();
    });
  });

  describe("SELECTION_CHANGE", () => {
    it("tracks the selected text and a non-empty range", async () => {
      const { router, ctx } = setup();

      await router.dispatch(
        MessageType.SELECTION_CHANGE,
        { selectedText: "hello", from: 3, to: 8 },
        ctx,
      );

      expect(getSelectedText()).toBe("hello");
      expect(getSelectionRange()).toEqual({ from: 3, to: 8 });
    });

    it("clears the range when the selection is collapsed", async () => {
      const { router, ctx } = setup();
      setSelectionRange({ from: 1, to: 2 });

      await router.dispatch(
        MessageType.SELECTION_CHANGE,
        { selectedText: "", from: 5, to: 5 },
        ctx,
      );

      expect(getSelectedText()).toBe("");
      expect(getSelectionRange()).toBeUndefined();
    });

    it("leaves the range untouched when from/to are not numbers", async () => {
      const { router, ctx } = setup();
      setSelectionRange({ from: 1, to: 2 });

      await router.dispatch(
        MessageType.SELECTION_CHANGE,
        { selectedText: "x" },
        ctx,
      );

      expect(getSelectionRange()).toEqual({ from: 1, to: 2 });
    });
  });
});
