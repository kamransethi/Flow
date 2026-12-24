/**
 * RESOLVE_PASTED_PATHS: the Explorer's "Copy Path" / "Copy Relative Path" put
 * plain text on the clipboard. When the webview pastes text that looks like
 * paths, it asks the host which of them are real files and gets back
 * document-relative links (the same link a dropped file gets).
 *
 * Security: the webview is untrusted input. Paths are length- and count-capped,
 * only existing regular files resolve, and images resolve to `null` so the
 * normal image paste flow keeps them.
 */

import * as path from "path";
import * as vscode from "vscode";
import { logWarn } from "../../core/logger";
import { postToWebview } from "../../core/postToWebview";
import { toErrorMessage } from "../../shared/errorUtils";
import { MessageType } from "../../shared/messageTypes";
import { isImagePath, MAX_PASTED_PATHS } from "../../shared/pastedPaths";
import { formatFileLinkLabel } from "../utils/pathUtils";
import type { HostPlugin } from "../hostPlugin";
import type { HandlerContext, RoutedMessage } from "../messageRouter";
import { resolveLocalFileToRelativeLink } from "./fileHandlers";
import { pathStyleFor } from "../../core/graph/pathStyle";

const SCOPE = "[Flow][PastedPaths]";
const MAX_PATH_LENGTH = 1024;

type ResolvedLink = { relativePath: string; text: string };

function isAbsolutePath(value: string): boolean {
  return (
    path.isAbsolute(value) ||
    path.win32.isAbsolute(value) ||
    value.startsWith("file://")
  );
}

function absoluteToUri(value: string): vscode.Uri {
  return value.startsWith("file://")
    ? vscode.Uri.parse(value)
    : vscode.Uri.file(value);
}

/** Where a workspace-relative path may live, most likely first. */
function relativeCandidates(value: string, ctx: HandlerContext): vscode.Uri[] {
  const documentUri = ctx.document.uri;
  const own = vscode.workspace.getWorkspaceFolder(documentUri);
  const folders = vscode.workspace.workspaceFolders ?? [];
  const ordered = own
    ? [own, ...folders.filter((f) => f.uri.fsPath !== own.uri.fsPath)]
    : [...folders];

  const candidates: string[] = [];
  for (const folder of ordered) {
    const p = pathStyleFor(folder.uri.fsPath, value);
    candidates.push(p.join(folder.uri.fsPath, value));
    // Multi-root "Copy Relative Path" is prefixed with the folder name.
    const [first, ...rest] = value.split(/[\\/]/);
    if (rest.length > 0 && first === p.basename(folder.uri.fsPath)) {
      candidates.push(p.join(folder.uri.fsPath, ...rest));
    }
  }
  const docPathStyle = pathStyleFor(documentUri.fsPath, value);
  candidates.push(
    docPathStyle.join(docPathStyle.dirname(documentUri.fsPath), value),
  );
  return candidates.map((fsPath) => vscode.Uri.file(fsPath));
}

async function isRegularFile(uri: vscode.Uri): Promise<boolean> {
  try {
    const stat = await vscode.workspace.fs.stat(uri);
    return (stat.type & vscode.FileType.File) !== 0;
  } catch {
    return false;
  }
}

async function findFile(
  value: string,
  ctx: HandlerContext,
): Promise<vscode.Uri | null> {
  const candidates = isAbsolutePath(value)
    ? [absoluteToUri(value)]
    : relativeCandidates(value, ctx);
  for (const uri of candidates) {
    if (await isRegularFile(uri)) return uri;
  }
  return null;
}

async function resolveOne(
  value: unknown,
  ctx: HandlerContext,
): Promise<ResolvedLink | null> {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_PATH_LENGTH ||
    isImagePath(value)
  ) {
    return null;
  }
  const uri = await findFile(value, ctx);
  if (!uri) return null;

  const resolved = await resolveLocalFileToRelativeLink(
    uri,
    pathStyleFor(uri.fsPath).basename(uri.fsPath),
    ctx,
    "Failed to link pasted file",
  );
  if (!resolved) return null;
  return {
    relativePath: resolved.relativePath,
    text: formatFileLinkLabel(resolved.filename),
  };
}

export async function handleResolvePastedPaths(
  message: RoutedMessage<typeof MessageType.RESOLVE_PASTED_PATHS>,
  ctx: HandlerContext,
): Promise<void> {
  const requestId: unknown = message.requestId;
  const paths: unknown = message.paths;
  if (typeof requestId !== "string") return;

  const list = Array.isArray(paths) ? paths.slice(0, MAX_PASTED_PATHS) : [];
  const links: Array<ResolvedLink | null> = [];
  try {
    for (const value of list) links.push(await resolveOne(value, ctx));
  } catch (error) {
    logWarn(SCOPE, `Could not resolve pasted paths: ${toErrorMessage(error)}`);
    links.length = 0;
  }
  await postToWebview(ctx.webview, MessageType.PASTED_PATHS_RESOLVED, {
    requestId,
    links: list.map((_, index) => links[index] ?? null),
  });
}

export const plugin: HostPlugin = {
  register(router) {
    router.register(MessageType.RESOLVE_PASTED_PATHS, handleResolvePastedPaths);
  },
};
