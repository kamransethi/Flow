/**
 * Host side of the Inspector "Issues" audit: answers the webview's file
 * existence checks and file-picker requests for broken-reference fixes.
 * Remote URLs are never checked.
 */

import * as path from "path";
import * as vscode from "vscode";
import { logWarn } from "../../core/logger";
import { MessageType } from "../../shared/messageTypes";
import {
  type HandlerContext,
  type MessageRouter,
  postToWebview,
} from "../messageRouter";
import type { HostPlugin } from "../hostPlugin";
import {
  getDocumentDirectory,
  resolveLocalUriWithStat,
} from "../utils/pathUtils";

const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"];

export function registerAuditHandlers(router: MessageRouter): void {
  router.register(MessageType.AUDIT_CHECK_FILE, handleCheckFile);
  router.register(MessageType.AUDIT_PICK_FILE, handlePickFile);
}

async function handleCheckFile(
  message: { type: string; requestId?: string; path?: string },
  ctx: HandlerContext,
): Promise<void> {
  const { requestId, path: target } = message;
  if (typeof requestId !== "string" || typeof target !== "string") return;

  try {
    const found = await resolveLocalUriWithStat(target, ctx.document);
    await postToWebview(ctx.webview, MessageType.AUDIT_CHECK_FILE_RESULT, {
      requestId,
      exists: found !== null,
    });
  } catch (error) {
    // No reply: the webview treats a missing answer as "unknown", which is
    // right for a stat failure that is not "file not found".
    logWarn("audit", `File check failed for "${target}": ${String(error)}`);
  }
}

async function handlePickFile(
  message: { type: string; requestId?: string; fileType?: string },
  ctx: HandlerContext,
): Promise<void> {
  const { requestId, fileType } = message;
  if (typeof requestId !== "string") return;

  const docDir = getDocumentDirectory(ctx.document);
  const picked = await vscode.window.showOpenDialog({
    canSelectMany: false,
    openLabel: "Select File",
    defaultUri: docDir ? vscode.Uri.file(docDir) : undefined,
    filters: fileType === "image" ? { Images: IMAGE_EXTENSIONS } : undefined,
  });

  await postToWebview(ctx.webview, MessageType.AUDIT_PICK_FILE_RESULT, {
    requestId,
    path: picked?.[0] ? relativeToDocument(picked[0].fsPath, docDir) : null,
  });
}

function relativeToDocument(fsPath: string, docDir: string | null): string {
  if (!docDir) return fsPath;
  const relative = path.relative(docDir, fsPath).split(path.sep).join("/");
  if (path.isAbsolute(relative)) return fsPath;
  return relative.startsWith("..") ? relative : `./${relative}`;
}

export const plugin: HostPlugin = {
  register(router, _ctx) {
    registerAuditHandlers(router);
  },
};
