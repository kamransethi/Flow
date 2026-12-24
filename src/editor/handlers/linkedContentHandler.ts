// src/editor/handlers/linkedContentHandler.ts
import * as vscode from "vscode";
import * as crypto from "crypto";
import { MessageType } from "../../shared/messageTypes";
import type { MessageRouter, HandlerContext } from "../messageRouter";
import {
  createEmptyXlsx,
  isXlsxPath,
  readXlsxAsIcBase64,
  writeIcBase64AsXlsx,
} from "../xlsx/xlsxHost";
import { resolveLinkedUri } from "../linkedFilePath";
import { reportXlsxError } from "../xlsx/xlsxErrors";
import { pathStyleFor } from "../../core/graph/pathStyle";

export function resolveLinkedFilePath(
  docPath: string,
  filename: string,
): string {
  const p = pathStyleFor(docPath, filename);
  return p.join(p.dirname(docPath), filename);
}

/**
 * Reads a linked file into the single opaque string the webview's
 * ContentRenderers consume. Text files are decoded as utf8, as always;
 * .xlsx files are binary, so they are converted to base64 IronCalc ic bytes
 * instead (a utf8 decode of a zip archive is meaningless, and it used to
 * leave spreadsheet blocks showing a "double-click to edit" placeholder with
 * no content at all). The renderer already knows from the linked file path
 * that the opaque string contains workbook bytes rather than CSV text.
 */
async function readLinkedFileForWebview(fileUri: vscode.Uri): Promise<string> {
  if (isXlsxPath(fileUri.fsPath)) {
    return readXlsxAsIcBase64(fileUri.fsPath);
  }
  // Document viewers are preview-only in notes: the inline card opens the
  // real viewer in a tab, so the binary payload never crosses postMessage.
  if (/\.(?:docx|pptx|pdf)$/i.test(fileUri.fsPath)) {
    return "";
  }
  const bytes = await vscode.workspace.fs.readFile(fileUri);
  return Buffer.from(bytes).toString("utf8");
}

/**
 * Opaque revision of a linked file's raw bytes (spec 108 / ADR 0008). It is a
 * hash of the on-disk bytes, so it is identical for two byte-identical files
 * and changes iff the content changes — the webview compares it to decide
 * whether a watcher event is its own echo or a genuine external edit, and the
 * write path compares it to detect a stale overwrite. Computed from raw bytes
 * (never the converted preview) so text and .xlsx share one notion of revision.
 * Returns undefined when the file cannot be read (missing/unreadable).
 */
export async function computeLinkedFileRevision(
  fileUri: vscode.Uri,
): Promise<string | undefined> {
  try {
    const bytes = await vscode.workspace.fs.readFile(fileUri);
    return crypto
      .createHash("sha256")
      .update(Buffer.from(bytes))
      .digest("hex")
      .slice(0, 16);
  } catch {
    return undefined;
  }
}

// Serialize writes per canonical absolute path so two rapid saves of the same
// sidecar can't interleave (last-writer-wins races, torn atomic swaps).
const writeQueues = new Map<string, Promise<unknown>>();
function enqueueWrite<T>(key: string, task: () => Promise<T>): Promise<T> {
  const prev = writeQueues.get(key) ?? Promise.resolve();
  const next = prev.then(task, task);
  writeQueues.set(
    key,
    next.then(
      () => undefined,
      () => undefined,
    ),
  );
  return next;
}

/**
 * Writes text atomically: write a sibling temp file, then rename over the
 * target, so a crash mid-write never leaves a truncated sidecar.
 */
async function writeTextAtomic(
  fileUri: vscode.Uri,
  content: string,
): Promise<void> {
  const tmpUri = vscode.Uri.file(
    `${fileUri.fsPath}.tmp-${crypto.randomBytes(6).toString("hex")}`,
  );
  await vscode.workspace.fs.writeFile(tmpUri, Buffer.from(content, "utf8"));
  try {
    await vscode.workspace.fs.rename(tmpUri, fileUri, { overwrite: true });
  } catch (err) {
    await vscode.workspace.fs.delete(tmpUri).then(undefined, () => undefined);
    throw err;
  }
}

function postWriteResult(
  webview: vscode.Webview,
  filePath: string,
  requestId: string | undefined,
  status: "ok" | "conflict" | "error",
  revision?: string,
  message?: string,
): void {
  webview.postMessage({
    type: MessageType.LINKED_FILE_WRITE_RESULT,
    filePath,
    requestId,
    status,
    revision,
    message,
  });
}

/**
 * Returns "conflict" when the file on disk has drifted from the revision the
 * webview last loaded and the user has not opted to overwrite; otherwise
 * "ok". A missing file (never created, or the very first write) is not a
 * conflict.
 */
async function detectWriteConflict(
  fileUri: vscode.Uri,
  expectedRevision: string | undefined,
  overwrite: boolean | undefined,
): Promise<"ok" | "conflict"> {
  if (overwrite || !expectedRevision) return "ok";
  const current = await computeLinkedFileRevision(fileUri);
  if (current === undefined) return "ok";
  return current === expectedRevision ? "ok" : "conflict";
}

export function updateMarkdownReferencesInText(
  text: string,
  oldPath: string,
  newPath: string,
): string {
  const escaped = oldPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(new RegExp(`\\]\\(${escaped}\\)`, "g"), `](${newPath})`);
}

// Module-level watcher registry, keyed by the file's absolute path so two
// documents in different folders that both reference "./chart.bpmn" get their
// own watcher instead of colliding on the relative path (spec 108 / ADR 0008).
// A single absolute file may be watched by several open editors; each
// subscriber webview remembers the relative path *it* used, because the
// webview matches change events on that relative path.
interface WatcherEntry {
  watcher: vscode.FileSystemWatcher;
  // webview → the relative filePath that webview refers to this file by
  subscribers: Map<vscode.Webview, string>;
  /** Pending grace-period re-check after a delete event. */
  deleteTimer?: ReturnType<typeof setTimeout>;
}
/** How long a delete may stand before the file is reported missing. */
const DELETE_GRACE_MS = 400;
const activeWatchers = new Map<string, WatcherEntry>();

async function broadcastChange(
  absolutePath: string,
  entry: WatcherEntry,
): Promise<void> {
  const fileUri = vscode.Uri.file(absolutePath);
  // A missing file (deleted then this change fires) is a different user
  // problem from a present-but-unreadable file, so stat first.
  if (!(await fileExists(fileUri))) {
    for (const [webview, relPath] of entry.subscribers) {
      webview.postMessage({
        type: MessageType.LINKED_FILE_CHANGED,
        filePath: relPath,
        exists: false,
      });
    }
    return;
  }
  let content: string | undefined;
  let revision: string | undefined;
  try {
    content = await readLinkedFileForWebview(fileUri);
    revision = await computeLinkedFileRevision(fileUri);
  } catch {
    // Present but unreadable (e.g. the native engine can't parse it right now):
    // report it still exists with no content so the block keeps its last good
    // render rather than flashing a "file is gone" state.
    content = undefined;
  }
  for (const [webview, relPath] of entry.subscribers) {
    webview.postMessage({
      type: MessageType.LINKED_FILE_CHANGED,
      filePath: relPath,
      exists: true,
      content,
      revision,
    });
  }
}

function ensureFileWatcher(
  filePath: string,
  absolutePath: string,
  webview: vscode.Webview,
): void {
  const existing = activeWatchers.get(absolutePath);
  if (existing) {
    existing.subscribers.set(webview, filePath);
    return;
  }
  const watcher = vscode.workspace.createFileSystemWatcher(absolutePath);
  const entry: WatcherEntry = {
    watcher,
    subscribers: new Map([[webview, filePath]]),
  };
  watcher.onDidChange(() => void broadcastChange(absolutePath, entry));
  // A file that reappears after being deleted should re-render too, but not
  // every FileSystemWatcher surface (or test double) exposes onDidCreate.
  if (typeof watcher.onDidCreate === "function") {
    watcher.onDidCreate(() => void broadcastChange(absolutePath, entry));
  }
  // Many writers (the drawing editor, preview generators, atomic saves)
  // replace a file by deleting and recreating it. Reporting the delete at once
  // flashed "Linked file not found" and, by disposing the watcher, lost the
  // create event that would have fixed it. So wait out the grace period, then
  // re-stat: a file that is back is just a change; one that is still gone is
  // reported missing. The watcher stays alive either way, so a file that
  // reappears later re-renders on its own.
  watcher.onDidDelete(() => {
    entry.deleteTimer ??= setTimeout(() => {
      entry.deleteTimer = undefined;
      if (activeWatchers.get(absolutePath) !== entry) return; // torn down
      void broadcastChange(absolutePath, entry);
    }, DELETE_GRACE_MS);
  });
  activeWatchers.set(absolutePath, entry);
}

/**
 * Tears down every linked-file watcher subscription owned by a webview when
 * its editor closes, disposing the underlying watcher once no editor still
 * references the file. Called from MarkdownEditorProvider on panel dispose so
 * watchers no longer leak for the lifetime of the extension host.
 */
export function disposeLinkedContentWatchersForWebview(
  webview: vscode.Webview,
): void {
  for (const [absolutePath, entry] of activeWatchers) {
    if (!entry.subscribers.delete(webview)) continue;
    if (entry.subscribers.size === 0) {
      clearTimeout(entry.deleteTimer);
      entry.watcher.dispose();
      activeWatchers.delete(absolutePath);
    }
  }
}

export function registerLinkedContentHandlers(
  router: MessageRouter,
  context: vscode.ExtensionContext,
): void {
  router.register(MessageType.CREATE_LINKED_FILE, (message, ctx) =>
    handleCreateLinkedFile(message, ctx, context),
  );
  router.register(MessageType.READ_LINKED_FILE, (message, ctx) =>
    handleReadLinkedFile(message, ctx, context),
  );
  router.register(MessageType.WRITE_LINKED_FILE, handleWriteLinkedFile);
  router.register(MessageType.WRITE_XLSX_LINKED_FILE, (message, ctx) =>
    handleWriteXlsxLinkedFile(message, ctx, context),
  );
  router.register(MessageType.RENAME_LINKED_FILE, handleRenameLinkedFile);
  router.register(MessageType.CHECK_FILE_REFERENCES, handleCheckFileReferences);
}

async function handleCreateLinkedFile(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
  context: vscode.ExtensionContext,
): Promise<void> {
  const { filename, content, requestId } = message as unknown as {
    docPath: string;
    filename: string;
    content: string;
    format: string;
    requestId: string;
  };
  const docUri =
    ctx.document?.uri ?? vscode.window.activeTextEditor?.document.uri;
  if (!docUri) return;
  const fileUri = resolveLinkedUri(docUri, filename);
  if (!fileUri) return;
  if (isXlsxPath(filename)) {
    // An .xlsx is a zip archive — writing the renderer's text stub here
    // would produce a file no spreadsheet engine can open.
    try {
      createEmptyXlsx(fileUri.fsPath);
    } catch (err) {
      reportXlsxError(context, err, "create this Excel file");
      return;
    }
  } else {
    await vscode.workspace.fs.writeFile(fileUri, Buffer.from(content, "utf8"));
  }
  const relPath = `./${filename}`;
  ensureFileWatcher(relPath, fileUri.fsPath, ctx.webview);
  ctx.webview.postMessage({
    type: MessageType.LINKED_FILE_CREATED,
    filePath: relPath,
    requestId,
  });
}

async function handleReadLinkedFile(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
  context: vscode.ExtensionContext,
): Promise<void> {
  const { filePath, requestId } = message as unknown as {
    filePath: string;
    requestId: string;
  };
  const docUri =
    ctx.document?.uri ?? vscode.window.activeTextEditor?.document.uri;
  if (!docUri) return;
  const fileUri = resolveLinkedUri(docUri, filePath);
  const exists = fileUri !== undefined && (await fileExists(fileUri));
  if (!fileUri || !exists) {
    ctx.webview.postMessage({
      type: MessageType.LINKED_FILE_CHANGED,
      filePath,
      exists: false,
    });
    return;
  }
  let content: string;
  try {
    content = await readLinkedFileForWebview(fileUri);
  } catch (err) {
    // The file is there but unreadable — for .xlsx that is almost always the
    // missing native engine, which is a different user problem from "the
    // linked file is gone" and must not be reported as a missing file.
    reportXlsxError(context, err, "open this Excel file");
    ctx.webview.postMessage({
      type: MessageType.LINKED_FILE_CHANGED,
      filePath,
      exists: true,
    });
    return;
  }
  const revision = await computeLinkedFileRevision(fileUri);
  ensureFileWatcher(filePath, fileUri.fsPath, ctx.webview);
  ctx.webview.postMessage({
    type: MessageType.LINKED_FILE_READ,
    filePath,
    content,
    requestId,
    revision,
  });
}

async function fileExists(uri: vscode.Uri): Promise<boolean> {
  try {
    await vscode.workspace.fs.stat(uri);
    return true;
  } catch {
    return false;
  }
}

/**
 * Persists staged IronCalc bytes to an .xlsx sidecar and acknowledges the
 * resulting raw-byte revision. The markdown document itself is untouched.
 */
async function handleWriteXlsxLinkedFile(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
  context: vscode.ExtensionContext,
): Promise<void> {
  const { filePath, icBase64, requestId, expectedRevision, overwrite } =
    message as unknown as {
      filePath: string;
      icBase64: string;
      requestId?: string;
      expectedRevision?: string;
      overwrite?: boolean;
    };
  const docUri =
    ctx.document?.uri ?? vscode.window.activeTextEditor?.document.uri;
  if (!docUri || !filePath || !icBase64) return;
  const fileUri = resolveLinkedUri(docUri, filePath);
  if (!fileUri) {
    postWriteResult(
      ctx.webview,
      filePath,
      requestId,
      "error",
      undefined,
      "Linked file is outside the workspace.",
    );
    return;
  }
  await enqueueWrite(fileUri.fsPath, async () => {
    if (
      (await detectWriteConflict(fileUri, expectedRevision, overwrite)) ===
      "conflict"
    ) {
      const current = await computeLinkedFileRevision(fileUri);
      postWriteResult(ctx.webview, filePath, requestId, "conflict", current);
      return;
    }
    try {
      // .xlsx stays on the native binary adapter (ADR 0014) — never utf8.
      writeIcBase64AsXlsx(fileUri.fsPath, icBase64);
    } catch (err) {
      reportXlsxError(context, err, "save this Excel file");
      postWriteResult(
        ctx.webview,
        filePath,
        requestId,
        "error",
        undefined,
        "Could not save the spreadsheet file.",
      );
      return;
    }
    const revision = await computeLinkedFileRevision(fileUri);
    postWriteResult(ctx.webview, filePath, requestId, "ok", revision);
    // Kept for backward compatibility with existing listeners.
    ctx.webview.postMessage({
      type: MessageType.LINKED_FILE_WRITTEN,
      filePath,
    });
  });
}

async function handleWriteLinkedFile(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const { filePath, content, requestId, expectedRevision, overwrite } =
    message as unknown as {
      filePath: string;
      content: string;
      requestId?: string;
      expectedRevision?: string;
      overwrite?: boolean;
    };
  const docUri =
    ctx.document?.uri ?? vscode.window.activeTextEditor?.document.uri;
  if (!docUri) return;
  const fileUri = resolveLinkedUri(docUri, filePath);
  if (!fileUri) {
    postWriteResult(
      ctx.webview,
      filePath,
      requestId,
      "error",
      undefined,
      "Linked file is outside the workspace.",
    );
    return;
  }
  await enqueueWrite(fileUri.fsPath, async () => {
    if (
      (await detectWriteConflict(fileUri, expectedRevision, overwrite)) ===
      "conflict"
    ) {
      const current = await computeLinkedFileRevision(fileUri);
      postWriteResult(ctx.webview, filePath, requestId, "conflict", current);
      return;
    }
    try {
      await writeTextAtomic(fileUri, content);
    } catch {
      postWriteResult(
        ctx.webview,
        filePath,
        requestId,
        "error",
        undefined,
        "Could not save the linked file.",
      );
      return;
    }
    const revision = await computeLinkedFileRevision(fileUri);
    postWriteResult(ctx.webview, filePath, requestId, "ok", revision);
    ctx.webview.postMessage({
      type: MessageType.LINKED_FILE_WRITTEN,
      filePath,
    });
  });
}

async function handleRenameLinkedFile(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const { oldPath, newPath } = message as unknown as {
    oldPath: string;
    newPath: string;
    docPath: string;
  };
  const docUri =
    ctx.document?.uri ?? vscode.window.activeTextEditor?.document.uri;
  if (!docUri) return;
  const dir = vscode.Uri.joinPath(docUri, "..");
  const oldUri = vscode.Uri.joinPath(dir, oldPath.replace(/^\.\//, ""));
  const newUri = vscode.Uri.joinPath(dir, newPath.replace(/^\.\//, ""));
  await vscode.workspace.fs.rename(oldUri, newUri, { overwrite: false });
  await updateMarkdownReferences(oldPath, newPath);
  // Move the watcher from the old absolute path to the new one, carrying the
  // subscribers across so every open editor keeps watching the renamed file.
  const entry = activeWatchers.get(oldUri.fsPath);
  if (entry) {
    clearTimeout(entry.deleteTimer);
    entry.watcher.dispose();
    activeWatchers.delete(oldUri.fsPath);
    for (const subscriber of entry.subscribers.keys()) {
      ensureFileWatcher(newPath, newUri.fsPath, subscriber);
    }
  }
  ctx.webview.postMessage({
    type: MessageType.LINKED_FILE_RENAMED,
    oldPath,
    newPath,
  });
}

async function handleCheckFileReferences(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const { filePath } = message as unknown as { filePath: string };
  const mdFiles = await vscode.workspace.findFiles(
    "**/*.md",
    "**/node_modules/**",
  );
  const referencedBy: string[] = [];
  const escaped = filePath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`\\]\\(${escaped}\\)`);
  for (const uri of mdFiles) {
    const bytes = await vscode.workspace.fs.readFile(uri);
    const text = Buffer.from(bytes).toString("utf8");
    if (re.test(text)) referencedBy.push(uri.fsPath);
  }
  ctx.webview.postMessage({
    type: MessageType.FILE_REFERENCES_RESULT,
    filePath,
    referencedBy,
  });
}

async function updateMarkdownReferences(
  oldPath: string,
  newPath: string,
): Promise<void> {
  const mdFiles = await vscode.workspace.findFiles(
    "**/*.md",
    "**/node_modules/**",
  );
  for (const uri of mdFiles) {
    const bytes = await vscode.workspace.fs.readFile(uri);
    const text = Buffer.from(bytes).toString("utf8");
    const updated = updateMarkdownReferencesInText(text, oldPath, newPath);
    if (updated !== text) {
      await vscode.workspace.fs.writeFile(uri, Buffer.from(updated, "utf8"));
    }
  }
}

// HostPlugin manifest — delegates to the existing register function above.
import type { HostPlugin } from "../hostPlugin";
export const plugin: HostPlugin = {
  register(router, ctx) {
    registerLinkedContentHandlers(router, ctx.extensionContext);
  },
};
