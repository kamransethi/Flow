/**
 * File link picker recents handler (spec 173).
 *
 * RECORD_FILE_LINK_PICK: a file was picked (or an Explorer file dropped).
 * The payload path is document-relative; it is stored workspace-relative in
 * `workspaceState` so every document sees the same recents. Fire and forget:
 * no reply. Storage and validation: services/fileLinkRecents.ts.
 */

import type * as vscode from "vscode";
import { MessageType } from "../../shared/messageTypes";
import { type HandlerContext, type MessageRouter } from "../messageRouter";
import type { HostPlugin } from "../hostPlugin";
import { recordFileLinkRecent } from "../../services/fileLinkRecents";
import { pathStyleFor } from "../../core/graph/pathStyle";
import { getWorkspaceFileIndex } from "../../services/workspaceFileIndex";

export async function handleRecordFileLinkPick(
  message: { type: string; path?: unknown },
  ctx: HandlerContext,
  context: vscode.ExtensionContext,
): Promise<void> {
  const picked = message.path;
  if (typeof picked !== "string" || picked.length === 0) return;
  const { document } = ctx;
  if (document.uri.scheme !== "file") return;

  // Document-relative (`../media/a.png`, no fragment) to absolute to index path.
  const clean = picked.split("#")[0].split("?")[0];
  let decoded = clean;
  try {
    decoded = decodeURIComponent(clean);
  } catch {
    // keep the raw text
  }
  const p = pathStyleFor(document.uri.fsPath, decoded);
  if (!decoded || p.isAbsolute(decoded)) return;
  const abs = p.resolve(p.dirname(document.uri.fsPath), decoded);
  const indexPath = getWorkspaceFileIndex().toIndexPath(abs);
  if (!indexPath) return;
  await recordFileLinkRecent(context, indexPath);
}

export function registerFileLinkPickerHandlers(
  router: MessageRouter,
  context: vscode.ExtensionContext,
): void {
  router.register(MessageType.RECORD_FILE_LINK_PICK, (message, ctx) =>
    handleRecordFileLinkPick(message, ctx, context),
  );
}

export const plugin: HostPlugin = {
  register(router, ctx) {
    registerFileLinkPickerHandlers(router, ctx.extensionContext);
  },
};
