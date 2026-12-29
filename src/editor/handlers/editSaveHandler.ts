/**
 * Author: Flux Software
 *
 * Edit and save lifecycle handlers for the markdown editor.
 * Extracted from MarkdownEditorProvider for modularity.
 */

import * as vscode from "vscode";
import { MessageType } from "../../shared/messageTypes";
import {
  postToWebview,
  type HandlerContext,
  type MessageRouter,
} from "../messageRouter";
import { toErrorMessage } from "../../shared/errorUtils";
import {
  setSelectedText,
  setSelectionRange,
  markWebviewReady,
  takePendingScrollAnchor,
  takePendingOpenProperties,
} from "../../core/activeWebview";
import { foamIntegration } from "../../features/flow/foamIntegration";
import { type DocumentSync } from "./documentSyncHandler";
import { logError } from "../../core/logger";

/** Register all edit/save lifecycle message handlers with the router. */
export function registerEditSaveHandlers(
  router: MessageRouter,
  sync: DocumentSync,
  getWebviewSettings: () => object,
): void {
  router.register(MessageType.EDIT, (message, ctx) =>
    handleEdit(message, ctx, sync),
  );
  router.register(MessageType.SAVE_AND_EDIT, (message, ctx) =>
    handleSaveAndEdit(message, ctx, sync),
  );
  router.register(MessageType.SAVE, (message, ctx) =>
    handleSave(message, ctx, sync),
  );
  router.register(MessageType.SAVE_BLOCKED, (_message, ctx) =>
    handleSaveBlocked(ctx, sync),
  );
  router.register(MessageType.READY, (message, ctx) =>
    handleReady(message, ctx, sync, getWebviewSettings),
  );
  router.register(MessageType.OUTLINE_UPDATED, handleOutlineUpdated);
  router.register(MessageType.SELECTION_CHANGE, handleSelectionChange);
}

function handleEdit(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
  sync: DocumentSync,
): void {
  // Enqueue edit to ensure we don't apply overlapping edits which can confuse VS Code
  void sync.enqueueEdit(ctx.document.uri.toString(), () =>
    sync.applyEdit(message.content as string, ctx.document),
  );
}

async function handleSaveAndEdit(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
  sync: DocumentSync,
): Promise<void> {
  const contentStr = (message.content as string) || "";
  const requestId =
    typeof message.requestId === "string" && message.requestId.trim().length > 0
      ? message.requestId
      : "save-unknown";

  void sync.enqueueEdit(ctx.document.uri.toString(), async () => {
    try {
      const applied = await sync.applyEdit(contentStr, ctx.document);
      if (!applied) {
        await sync.markDirty(ctx.document);
        return;
      }
      const saved = await ctx.document.save();

      ctx.webview.postMessage({ type: MessageType.SAVED, requestId });

      // Proactive visible signal to user
      if (saved) {
        vscode.window.setStatusBarMessage("$(check) Markdown saved", 3000);
      } else {
        vscode.window.setStatusBarMessage(
          "$(circle-slash) Markdown already saved",
          2000,
        );
      }
    } catch (err) {
      logError(
        "[Flow][Save]",
        `[${requestId}] Critical error in saveAndEdit: ${err}`,
        { toast: false },
      );
      vscode.window.showErrorMessage(`Save failed: ${toErrorMessage(err)}`);
    }
  });
}

/**
 * The webview could not serialize a block, so it sent no content (spec 135
 * AC6). The file stays untouched; the document is marked dirty so closing
 * the tab still prompts instead of dropping the unsaved edits.
 */
function handleSaveBlocked(ctx: HandlerContext, sync: DocumentSync): void {
  void sync.enqueueEdit(ctx.document.uri.toString(), () =>
    sync.markDirty(ctx.document),
  );
}

async function handleSave(
  _message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
  sync: DocumentSync,
): Promise<void> {
  void sync.enqueueEdit(ctx.document.uri.toString(), async () => {
    try {
      const saved = await ctx.document.save();
      ctx.webview.postMessage({ type: MessageType.SAVED });

      if (saved) {
        vscode.window.setStatusBarMessage("$(check) Markdown saved", 3000);
      }
    } catch (err) {
      logError("[Flow][Save]", `Critical error in save: ${err}`, {
        toast: false,
      });
      vscode.window.showErrorMessage(`Save failed: ${toErrorMessage(err)}`);
    }
  });
}

async function handleReady(
  _message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
  sync: DocumentSync,
  getWebviewSettings: () => object,
): Promise<void> {
  // Webview is ready, send initial content and settings
  // Force resync to ensure editor is populated even if host thinks it's in sync
  await sync.updateWebview(ctx.document, ctx.webview, true);
  // Also send settings separately
  const settings = getWebviewSettings();

  ctx.webview.postMessage({
    type: MessageType.SETTINGS_UPDATE,
    ...settings,
  });

  // Push wikilink note index scoped to this document's workspace folder
  if (ctx.sendNoteIndex) {
    ctx.sendNoteIndex();
  } else {
    void postToWebview(
      ctx.webview,
      MessageType.NOTE_INDEX,
      foamIntegration.getNoteIndexPayload(ctx.document.uri),
    );
  }

  // Register this webview as ready and, if this document was opened by
  // following a `file.md#anchor` link, scroll to that heading now that its
  // content has been synced (content message is queued before this one).
  markWebviewReady(ctx.document.uri, ctx.webview);
  const pendingAnchor = takePendingScrollAnchor(ctx.document.uri);
  if (pendingAnchor) {
    ctx.webview.postMessage({
      type: MessageType.SCROLL_TO_ANCHOR,
      slug: pendingAnchor,
    });
  }
  const pendingProperties = takePendingOpenProperties(ctx.document.uri);
  if (pendingProperties) {
    void postToWebview(
      ctx.webview,
      MessageType.OPEN_PROPERTIES_TAB,
      pendingProperties,
    );
  }
}

function handleOutlineUpdated(): void {
  // No-op: outline updates are processed by the webview only
}

function handleSelectionChange(message: {
  type: string;
  [key: string]: unknown;
}): void {
  const pos = message.pos as number | undefined;
  void pos;
  // Track selected text so Copilot and other extensions can access it
  const selText = (message.selectedText as string) ?? "";
  setSelectedText(selText);
  // Track selection range for Copilot context
  const selFrom = message.from as number | undefined;
  const selTo = message.to as number | undefined;
  if (typeof selFrom === "number" && typeof selTo === "number") {
    setSelectionRange(
      selFrom !== selTo ? { from: selFrom, to: selTo } : undefined,
    );
  }
}

// HostPlugin manifest — delegates to the existing register function above.
import type { HostPlugin } from "../hostPlugin";
export const plugin: HostPlugin = {
  register(router, ctx) {
    registerEditSaveHandlers(router, ctx.sync, ctx.getWebviewSettings);
  },
};
