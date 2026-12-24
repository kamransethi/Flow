/**
 * Author: Flux Software
 *
 * File and navigation handlers for the markdown editor.
 * Extracted from MarkdownEditorProvider for modularity.
 */

import * as vscode from "vscode";
import * as path from "path";
import { MessageType } from "../../shared/messageTypes";
import { toErrorMessage } from "../../shared/errorUtils";
import { extractHeadings } from "../../shared/headingUtils";
import { type HandlerContext, type MessageRouter } from "../messageRouter";
import {
  formatFileLinkLabel,
  isWithinWorkspace,
  resolveMediaTargetFolder,
  resolveMediaListingFolder,
  createUniqueTargetFile,
  resolveLocalUri,
} from "../utils/pathUtils";
import {
  openExternalLinkUrl,
  openFileLinkTarget,
} from "../utils/linkNavigation";
import { pathStyleFor } from "../../core/graph/pathStyle";
import { getWikilinkDatabase } from "../../features/flow/index";
import { parseDocumentFile } from "../../core/graph/indexer";
import {
  buildNavigationResponse,
  reindexDocumentLinks,
} from "../utils/navigationContext";
import {
  buildFileLinkGraphContext,
  listMtimeCandidates,
  rankFileLinkCandidates,
} from "../utils/fileLinkRanking";
import {
  getWorkspaceFileIndex,
  type WorkspaceFileIndex,
} from "../../services/workspaceFileIndex";
import { getFileLinkRecents } from "../../services/fileLinkRecents";
import * as crypto from "crypto";
import { logError, logInfo, logWarn } from "../../core/logger";
const fail = (m: string) => logError("[Flow][Files]", m, { toast: false });
const info = (m: string) => logInfo("[Flow][Files]", m);
/** Register all file/navigation message handlers with the router. */
export function registerFileHandlers(
  router: MessageRouter,
  extensionContext?: vscode.ExtensionContext,
): void {
  recentsContext = extensionContext;
  router.register(MessageType.OPEN_FILE_AT_LOCATION, handleOpenFileAtLocation);
  router.register(MessageType.SEARCH_FILES, handleSearchFiles);
  router.register(MessageType.GET_FILE_HEADINGS, handleGetFileHeadings);
  router.register(MessageType.OPEN_EXTERNAL_LINK, handleOpenExternalLink);
  router.register(MessageType.OPEN_IMAGE, handleOpenImage);
  router.register(MessageType.OPEN_FILE_LINK, handleOpenFileLink);
  router.register(MessageType.BROWSE_LOCAL_FILE, handleBrowseLocalFile);
  router.register(MessageType.HANDLE_FILE_LINK_DROP, handleFileLinkDrop);
  router.register(MessageType.RESOLVE_DROPPED_FILE, handleResolveDroppedFile);
  router.register(MessageType.GET_MARKDOWN_FILES, handleGetMarkdownFiles);
  router.register(MessageType.SAVE_AND_OPEN_FILE, handleSaveAndOpenFile);
  router.register(MessageType.SAVE_FILES, handleSaveFiles);
  router.register(MessageType.OPEN_DRAWIO_FILE, handleOpenDrawioFile);
  router.register(
    MessageType.OPEN_SYSTEM_IMAGE_VIEWER,
    handleOpenSystemImageViewer,
  );
  router.register(MessageType.GET_WORKSPACE_FILES, handleGetWorkspaceFiles);
  router.register(
    MessageType.NAVIGATION_CONTEXT_REQUEST,
    handleNavigationContextRequest,
  );
  router.register(
    MessageType.REFRESH_DOCUMENT_LINKS,
    handleRefreshDocumentLinks,
  );
}

export async function handleOpenFileAtLocation(
  message: { type: string; [key: string]: unknown },
  _ctx: HandlerContext,
): Promise<void> {
  const fsPath = message.fsPath as string;
  const line = message.line as number | undefined;
  const openToSide = (message.openToSide as boolean) ?? false;

  try {
    if (!fsPath) {
      throw new Error("Missing fsPath");
    }

    const uri = vscode.Uri.file(fsPath);
    const doc = await vscode.workspace.openTextDocument(uri);

    const zeroBasedLine = typeof line === "number" && line > 0 ? line - 1 : 0;
    const position = new vscode.Position(zeroBasedLine, 0);
    const selection = new vscode.Range(position, position);

    await vscode.window.showTextDocument(doc, {
      viewColumn: openToSide
        ? vscode.ViewColumn.Beside
        : vscode.ViewColumn.Active,
      selection,
      preserveFocus: false,
    });
  } catch (error) {
    const errorMessage = toErrorMessage(error);
    fail(`Failed to open file: ${errorMessage}`);
    vscode.window.showErrorMessage(`Failed to open file: ${errorMessage}`);
  }
}

/** Files `stat`ted for modification-time ordering of the empty-query list. */
const MTIME_CANDIDATE_LIMIT = 200;

/** Modification times for the files that decide ordering. Failures skipped. */
async function readMtimes(
  index: WorkspaceFileIndex,
  paths: readonly string[],
): Promise<Map<string, number>> {
  const mtimes = new Map<string, number>();
  await Promise.all(
    paths.map(async (p) => {
      const fsPath = index.toFsPath(p);
      if (!fsPath) return;
      try {
        const stat = await vscode.workspace.fs.stat(vscode.Uri.file(fsPath));
        mtimes.set(p, stat.mtime);
      } catch {
        // deleted since indexing; ordering falls back to name
      }
    }),
  );
  return mtimes;
}

/** Extension context for recents; set when the handlers are registered. */
let recentsContext: vscode.ExtensionContext | undefined;

/**
 * Handle file search request from webview (spec 173).
 *
 * One host ranking for `/File Link`, `/Image` and the link dialog: candidates
 * come from the cached workspace file index (no `findFiles` per query),
 * ordered by `rankFileLinkCandidates`. Rows carry document-relative paths.
 */
export async function handleSearchFiles(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const { webview, document } = ctx;
  const requestId = (message.requestId as number) || 0;
  try {
    const query = typeof message.query === "string" ? message.query : "";
    const mode = message.mode === "image" ? "image" : "fileLink";

    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders || workspaceFolders.length === 0) {
      webview.postMessage({
        type: MessageType.FILE_SEARCH_RESULTS,
        results: [],
        requestId,
      });
      return;
    }

    const index = getWorkspaceFileIndex();
    const files = await index.getFiles();
    const isFileDoc = document.uri.scheme === "file";
    const docPath = (isFileDoc && index.toIndexPath(document.uri.fsPath)) || "";

    let db: ReturnType<typeof getWikilinkDatabase>;
    try {
      db = getWikilinkDatabase(workspaceFolders[0].uri.fsPath);
    } catch {
      db = undefined; // graph not available: Linked stays empty (R11)
    }
    const graph = buildFileLinkGraphContext(db ?? null, docPath);

    const listing = resolveMediaListingFolder(document, ctx.getConfig);
    const mediaFolder = listing.folder
      ? (index.toIndexPath(`${listing.folder}/x`)?.replace(/\/x$/, "") ?? null)
      : null;

    const recents = recentsContext ? getFileLinkRecents(recentsContext) : [];

    const emptyQuery = query.trim().length === 0;
    const mtimes = emptyQuery
      ? await readMtimes(
          index,
          listMtimeCandidates({
            files,
            docPath,
            mediaFolder,
            hop2: graph.hop2,
            limit: MTIME_CANDIDATE_LIMIT,
          }),
        )
      : new Map<string, number>();

    const ranked = rankFileLinkCandidates({
      files,
      docPath,
      mediaFolder,
      mediaShared: listing.shared,
      recents,
      ...graph,
      mtimes,
      query,
      mode,
    });

    const docDir = isFileDoc ? path.dirname(document.uri.fsPath) : null;
    const results = ranked.map((candidate) => {
      const fsPath = index.toFsPath(candidate.path);
      let relativePath = candidate.path;
      if (docDir && fsPath) {
        relativePath =
          path.relative(docDir, fsPath).replace(/\\/g, "/") ||
          candidate.filename;
      }
      return { ...candidate, path: relativePath };
    });

    webview.postMessage({
      type: MessageType.FILE_SEARCH_RESULTS,
      results,
      requestId,
    });
  } catch (error) {
    fail(`Error searching files: ${error}`);
    webview.postMessage({
      type: MessageType.FILE_SEARCH_RESULTS,
      results: [],
      requestId,
      error: "Failed to search files",
    });
  }
}

/**
 * Extract headings from a markdown file for cross-file heading linking.
 * Uses regex-based extraction since TipTap is not available on the extension side.
 */
export async function handleGetFileHeadings(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const { document, webview } = ctx;
  try {
    const filePath = message.filePath as string;
    const requestId = (message.requestId as number) || 0;

    if (!filePath) {
      webview.postMessage({
        type: MessageType.FILE_HEADINGS_RESULT,
        headings: [],
        requestId,
      });
      return;
    }

    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders || workspaceFolders.length === 0) {
      webview.postMessage({
        type: MessageType.FILE_HEADINGS_RESULT,
        headings: [],
        requestId,
      });
      return;
    }

    // Resolve the file path relative to the current document's directory
    const docDir = path.dirname(document.uri.fsPath);
    let resolvedPath: string;

    if (path.isAbsolute(filePath)) {
      resolvedPath = filePath;
    } else {
      // Try document-relative first
      const docRelative = path.resolve(docDir, filePath);
      const workspaceRelative = path.resolve(
        workspaceFolders[0].uri.fsPath,
        filePath,
      );

      const fs = await import("fs");
      if (fs.existsSync(docRelative)) {
        resolvedPath = docRelative;
      } else if (fs.existsSync(workspaceRelative)) {
        resolvedPath = workspaceRelative;
      } else {
        webview.postMessage({
          type: MessageType.FILE_HEADINGS_RESULT,
          headings: [],
          requestId,
        });
        return;
      }
    }

    const fileUri = vscode.Uri.file(resolvedPath);
    const fileContent = await vscode.workspace.fs.readFile(fileUri);
    const text = Buffer.from(fileContent).toString("utf-8");

    const headings = extractHeadings(text).map((h) => ({
      text: h.text,
      level: h.level,
      slug: h.slug,
    }));

    webview.postMessage({
      type: MessageType.FILE_HEADINGS_RESULT,
      headings,
      requestId,
    });
  } catch (error) {
    fail(`Error extracting file headings: ${error}`);
    const requestId = (message.requestId as number) || 0;
    webview.postMessage({
      type: MessageType.FILE_HEADINGS_RESULT,
      headings: [],
      requestId,
    });
  }
}

/** Handle external link navigation (open in browser). */
export async function handleOpenExternalLink(
  message: { type: string; [key: string]: unknown },
  _ctx: HandlerContext,
): Promise<void> {
  await openExternalLinkUrl((message.url as string) || "");
}

/**
 * Handle image link navigation (open image in VS Code preview)
 */
export async function handleOpenImage(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const { document } = ctx;
  const imagePath = String(message.path || "");
  if (!imagePath) {
    logWarn("[Flow][Files]", `No image path provided`);
    return;
  }

  const imageUri = await resolveLocalUri(imagePath, document);
  if (!imageUri) {
    vscode.window.showErrorMessage(`Image not found: ${imagePath}`);
    return;
  }

  try {
    await vscode.commands.executeCommand("vscode.open", imageUri);
  } catch (err) {
    vscode.window.showErrorMessage(
      `Failed to open image: ${toErrorMessage(err)}`,
    );
  }
}

/** Handle file link navigation (open file in VS Code). */
export async function handleOpenFileLink(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  await openFileLinkTarget((message.path as string) || "", ctx.document, {
    openToSide: message.openToSide === true,
  });
}

/**
 * Handle browsing for a local file to link
 */
export async function handleBrowseLocalFile(
  _message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const { document, webview } = ctx;
  const documentDir = vscode.Uri.joinPath(document.uri, "..");
  const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
  const workspacePath = workspaceFolder?.uri.fsPath;

  const uris = await vscode.window.showOpenDialog({
    canSelectMany: false,
    openLabel: "Select File",
    defaultUri: documentDir,
  });

  if (uris && uris.length > 0) {
    const selectedUri = uris[0];
    const selectedPath = selectedUri.fsPath;
    const pathModule = await import("path");

    let finalUri = selectedUri;
    const isOutsideWorkspace = workspacePath
      ? !selectedPath.startsWith(workspacePath + pathModule.sep) &&
        selectedPath !== workspacePath
      : true;

    if (isOutsideWorkspace) {
      // Copy file to workspace media folder
      const mediaFolderName = ctx.getConfig<string>("mediaPath", "media");
      const targetDir = resolveMediaTargetFolder(
        document,
        mediaFolderName,
        ctx.getConfig,
      );

      if (targetDir) {
        try {
          // Ensure target directory exists
          await vscode.workspace.fs.createDirectory(vscode.Uri.file(targetDir));

          const fileName = pathModule.basename(selectedPath);
          const targetPath = pathModule.join(targetDir, fileName);
          const targetUri = vscode.Uri.file(targetPath);

          // Copy the file
          await vscode.workspace.fs.copy(selectedUri, targetUri, {
            overwrite: true,
          });
          finalUri = targetUri;

          // Generate user-friendly message about file location
          const mediaPathBase = ctx.getConfig<string>(
            "mediaPathBase",
            "relativeToDocument",
          );
          let locationMsg = "";
          if (mediaPathBase === "sameNameFolder") {
            locationMsg = `Copied to same-name folder (Media Path Base: sameNameFolder)`;
          } else if (mediaPathBase === "workspaceFolder") {
            locationMsg = `Copied to workspace root → ${mediaFolderName}/ (Media Path Base: workspaceFolder)`;
          } else {
            // relativeToDocument
            locationMsg = `Copied to document folder → ${mediaFolderName}/ (Media Path Base: relativeToDocument)`;
          }
          vscode.window.setStatusBarMessage(locationMsg, 2000);
        } catch (error) {
          vscode.window.showErrorMessage(
            `Failed to copy file: ${toErrorMessage(error)}`,
          );
          // Continue with original path if copy fails
        }
      }
    }

    // Calculate relative path from document directory to final file
    const docDirPath = documentDir.fsPath;
    const finalFsPath = finalUri.fsPath;

    let relativePath = pathModule.relative(docDirPath, finalFsPath);
    // Ensure forward slashes
    relativePath = relativePath.replace(/\\/g, "/");

    webview.postMessage({
      type: MessageType.LOCAL_FILE_SELECTED,
      filename: pathModule.basename(finalFsPath),
      path: relativePath,
      suggestedText: formatFileLinkLabel(pathModule.basename(finalFsPath)),
    });
  }
}

/**
 * Copy `sourceUri` into the workspace media folder if it's outside the
 * workspace, then compute its path relative to the document's directory.
 * Shared by `handleFileLinkDrop` (whole-editor drop, inserts immediately)
 * and `handleResolveDroppedFile` (FileSearchPicker's Explorer drop target,
 * resolves without inserting) so both behave identically for edge cases
 * (multi-root workspaces, dragging a file that lives outside the
 * workspace, copy failures, etc).
 *
 * Returns `null` (after showing an error message) if the file couldn't be
 * resolved.
 */
export async function resolveLocalFileToRelativeLink(
  sourceUri: vscode.Uri,
  fileName: string,
  ctx: HandlerContext,
  errorPrefix: string,
): Promise<{ relativePath: string; filename: string } | null> {
  const { document } = ctx;
  let finalUri = sourceUri;
  const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
  const workspacePath = workspaceFolder?.uri.fsPath;
  const sourceIsInWorkspace = workspacePath
    ? isWithinWorkspace(sourceUri.fsPath, workspacePath)
    : false;

  if (!sourceIsInWorkspace) {
    const mediaFolderName = ctx.getConfig<string>("mediaPath", "media");
    const targetDir = resolveMediaTargetFolder(
      document,
      mediaFolderName,
      ctx.getConfig,
    );

    if (!targetDir) {
      vscode.window.showErrorMessage(
        "Cannot determine the attachments folder for this file.",
      );
      return null;
    }

    try {
      await vscode.workspace.fs.createDirectory(vscode.Uri.file(targetDir));
      const targetUri = await createUniqueTargetFile(
        vscode.Uri.file(targetDir),
        fileName,
      );
      await vscode.workspace.fs.copy(sourceUri, targetUri, {
        overwrite: false,
      });
      finalUri = targetUri;
    } catch (error) {
      const errorMessage = toErrorMessage(error);
      vscode.window.showErrorMessage(`${errorPrefix}: ${errorMessage}`);
      return null;
    }
  }
  const p = pathStyleFor(document.uri.fsPath, finalUri.fsPath);
  let relativePath = p
    .relative(p.dirname(document.uri.fsPath), finalUri.fsPath)
    .replace(/\\/g, "/");
  if (!relativePath.startsWith("..") && !relativePath.startsWith("./")) {
    relativePath = `./${relativePath}`;
  }

  return { relativePath, filename: p.basename(finalUri.fsPath) };
}

function sourcePathToUri(sourcePath: string): vscode.Uri {
  return sourcePath.startsWith("file://")
    ? vscode.Uri.file(decodeURIComponent(sourcePath.replace("file://", "")))
    : vscode.Uri.file(sourcePath);
}

export async function handleFileLinkDrop(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const { webview } = ctx;
  const sourcePath =
    typeof message.sourcePath === "string" ? message.sourcePath : "";
  const fileName =
    typeof message.fileName === "string"
      ? message.fileName
      : path.basename(sourcePath);
  const insertPosition =
    typeof message.insertPosition === "number"
      ? message.insertPosition
      : undefined;

  if (!sourcePath) {
    vscode.window.showErrorMessage(
      "Could not determine the dropped file path.",
    );
    return;
  }

  const resolved = await resolveLocalFileToRelativeLink(
    sourcePathToUri(sourcePath),
    fileName,
    ctx,
    "Failed to copy dropped file",
  );
  if (!resolved) return;

  webview.postMessage({
    type: MessageType.INSERT_FILE_LINK,
    relativePath: resolved.relativePath,
    text: formatFileLinkLabel(resolved.filename),
    insertPosition,
  });
}

/**
 * Resolve a file dropped from VS Code's own Explorer onto a
 * `FileSearchPicker` (see components/FileSearchPicker.ts) into a
 * document-relative link, without inserting it — the response is used
 * exactly like a clicked search result. Distinct from `handleFileLinkDrop`,
 * which is the whole-editor drop target that inserts immediately.
 */
export async function handleResolveDroppedFile(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const { webview } = ctx;
  const sourcePath =
    typeof message.sourcePath === "string" ? message.sourcePath : "";
  const fileName =
    typeof message.fileName === "string"
      ? message.fileName
      : path.basename(sourcePath);
  const requestId =
    typeof message.requestId === "number" ? message.requestId : 0;

  if (!sourcePath) {
    vscode.window.showErrorMessage(
      "Could not determine the dropped file path.",
    );
    return;
  }

  const resolved = await resolveLocalFileToRelativeLink(
    sourcePathToUri(sourcePath),
    fileName,
    ctx,
    "Failed to link dropped file",
  );
  if (!resolved) return;

  webview.postMessage({
    type: MessageType.DROPPED_FILE_RESOLVED,
    filename: resolved.filename,
    path: resolved.relativePath,
    suggestedText: formatFileLinkLabel(resolved.filename),
    requestId,
  });
}

/**
 * Get list of markdown files in the same folder as the current document.
 * Returns up to 30 files, sorted alphabetically.
 */
export async function handleGetMarkdownFiles(
  _message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const { document, webview } = ctx;

  try {
    const documentDir = path.dirname(document.uri.fsPath);
    const entries = await vscode.workspace.fs.readDirectory(
      vscode.Uri.file(documentDir),
    );

    const markdownFiles = entries
      .filter(([name, type]) => {
        // File type 1 = file, and ends with .md
        return (
          type === vscode.FileType.File && name.toLowerCase().endsWith(".md")
        );
      })
      .map(([name]) => ({
        name,
        path: path.join(documentDir, name),
      }))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 30); // Limit to 30 files

    webview.postMessage({
      type: MessageType.MARKDOWN_FILES_RESULT,
      files: markdownFiles,
    });
  } catch (error) {
    const errorMessage = toErrorMessage(error);
    fail(`Failed to get markdown files: ${errorMessage}`);
    webview.postMessage({
      type: MessageType.MARKDOWN_FILES_RESULT,
      files: [],
      error: errorMessage,
    });
  }
}

/**
 * Open the selected markdown file with the Flow editor.
 */
export async function handleSaveAndOpenFile(
  message: { type: string; [key: string]: unknown },
  _ctx: HandlerContext,
): Promise<void> {
  const targetPath = message.filePath as string;

  try {
    if (!targetPath) {
      throw new Error("Missing filePath");
    }

    // Open the target file with the Flow custom editor
    const uri = vscode.Uri.file(targetPath);
    await vscode.commands.executeCommand("vscode.openWith", uri, "flow.editor");
  } catch (error) {
    const errorMessage = toErrorMessage(error);
    fail(`Failed to open file: ${errorMessage}`);
    vscode.window.showErrorMessage(`Failed to open file: ${errorMessage}`);
  }
}

/**
 * Handle a multi-file drop: save all provided files to the workspace media
 * folder and return their relative paths so the webview can build a bullet list.
 *
 * Reuses the same media-folder resolution and collision-safe naming as image saves.
 */
export async function handleSaveFiles(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const { document, webview } = ctx;
  const requestId = message.requestId as string;
  const filesToSave = message.files as Array<{
    name: string;
    data: number[];
    mimeType: string;
  }>;
  const targetFolderName =
    (message.targetFolder as string) ||
    ctx.getConfig<string>("mediaPath", "media");

  if (!filesToSave || filesToSave.length === 0) {
    webview.postMessage({
      type: MessageType.FILES_SAVED,
      requestId,
      savedFiles: [],
    });
    return;
  }

  const targetDir = resolveMediaTargetFolder(
    document,
    targetFolderName,
    ctx.getConfig,
  );
  if (!targetDir) {
    const err = "Cannot save files: no base directory available";
    vscode.window.showErrorMessage(err);
    webview.postMessage({
      type: MessageType.FILE_SAVE_ERROR,
      requestId,
      error: err,
    });
    return;
  }

  try {
    await vscode.workspace.fs.createDirectory(vscode.Uri.file(targetDir));

    const savedFiles: Array<{ name: string; relativePath: string }> = [];

    for (const file of filesToSave) {
      const targetUri = await createUniqueTargetFile(
        vscode.Uri.file(targetDir),
        file.name,
      );
      await vscode.workspace.fs.writeFile(targetUri, new Uint8Array(file.data));

      const docDir = path.dirname(document.uri.fsPath);
      let relativePath = path
        .relative(docDir, targetUri.fsPath)
        .replace(/\\/g, "/");
      if (!relativePath.startsWith("..") && !relativePath.startsWith("./")) {
        relativePath = "./" + relativePath;
      }

      savedFiles.push({ name: path.basename(targetUri.fsPath), relativePath });
    }

    webview.postMessage({
      type: MessageType.FILES_SAVED,
      requestId,
      savedFiles,
    });
  } catch (error) {
    const errorMessage = toErrorMessage(error);
    vscode.window.showErrorMessage(`Failed to save files: ${errorMessage}`);
    webview.postMessage({
      type: MessageType.FILE_SAVE_ERROR,
      requestId,
      error: errorMessage,
    });
  }
}

/**
 * Open a .drawio.svg file in the Draw.io Integration extension.
 *
 * Resolution order:
 * 1. Resolve the relative path against the current document's directory.
 * 2. Try to open with `hediet.vscode-drawio` editor ID.
 * 3. If that fails (extension not installed), offer two actions:
 *    - "Install Draw.io Integration" → opens marketplace page
 *    - "Open as SVG" → falls back to default VS Code viewer
 */
export async function handleOpenDrawioFile(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const { document } = ctx;
  const rawPath = String(message.path || "");
  if (!rawPath) return;

  const fileUri = await resolveLocalUri(rawPath, document);
  if (!fileUri) {
    vscode.window.showErrorMessage(`Diagram file not found: ${rawPath}`);
    return;
  }

  await openWithDrawio(fileUri);
}

/**
 * Open a local image file with the OS's default image viewer (Preview on
 * macOS, Photos on Windows), giving native zoom/pan/rotate for free instead
 * of building a bundled viewer.
 */
export async function handleOpenSystemImageViewer(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const { document } = ctx;
  const rawPath = String(message.path || "");
  if (!rawPath) return;

  const fileUri = await resolveLocalUri(rawPath, document);
  if (!fileUri) {
    vscode.window.showErrorMessage(`Image file not found: ${rawPath}`);
    return;
  }

  await vscode.env.openExternal(fileUri);
}

/**
 * Open `uri` using VS Code's default handler.
 * If Draw.io Integration is installed it will open as a diagram editor;
 * otherwise VS Code falls back to displaying the file as SVG/text.
 */
async function openWithDrawio(uri: vscode.Uri): Promise<void> {
  try {
    // ViewColumn.Active opens as a new tab in the same editor group.
    // The markdown editor tab stays and can be clicked back to.
    await vscode.commands.executeCommand(
      "vscode.open",
      uri,
      vscode.ViewColumn.Active,
    );
  } catch (err) {
    vscode.window.showErrorMessage(
      `Failed to open diagram: ${toErrorMessage(err)}`,
    );
  }
}

/**
 * Handle bulk workspace file list request for client-side caching.
 */
export async function handleGetWorkspaceFiles(
  _message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const { webview, document } = ctx;
  try {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders || workspaceFolders.length === 0) {
      webview.postMessage({
        type: MessageType.WORKSPACE_FILES_RESULT,
        results: [],
      });
      return;
    }

    // Cached, watcher-maintained list shared with the file link pickers — no
    // full-workspace findFiles scan per editor tab.
    const index = getWorkspaceFileIndex();
    const files = await index.getFiles();
    const docDir = path.dirname(document.uri.fsPath);

    const results = files.map((indexPath) => {
      const fsPath = index.toFsPath(indexPath) ?? indexPath;
      const filename = path.basename(fsPath);
      let relativePath = path.relative(docDir, fsPath).replace(/\\/g, "/");
      if (!relativePath) relativePath = filename;

      return {
        filename,
        path: relativePath,
      };
    });

    webview.postMessage({
      type: MessageType.WORKSPACE_FILES_RESULT,
      results,
    });
  } catch (error) {
    fail(`Error getting workspace files: ${error}`);
    webview.postMessage({
      type: MessageType.WORKSPACE_FILES_RESULT,
      results: [],
      error: "Failed to get workspace files",
    });
  }
}

export async function handleNavigationContextRequest(
  message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const { document, webview } = ctx;
  const documentUri = document.uri;

  try {
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(documentUri);
    const workspacePath = workspaceFolder?.uri.fsPath;
    if (!workspacePath) {
      webview.postMessage({
        type: MessageType.NAVIGATION_CONTEXT_RESULT,
        requestId: message.requestId,
        documentUri: documentUri.toString(),
        headings: [],
        references: { outgoing: [], backlinks: [] },
      });
      return;
    }

    const relPath = path
      .relative(workspacePath, documentUri.fsPath)
      .split(path.sep)
      .join("/");
    const db = getWikilinkDatabase(workspacePath);
    if (!db) {
      webview.postMessage({
        type: MessageType.NAVIGATION_CONTEXT_RESULT,
        requestId: message.requestId,
        documentUri: documentUri.toString(),
        headings: [],
        references: { outgoing: [], backlinks: [] },
      });
      return;
    }

    const references = buildNavigationResponse(db, relPath, workspacePath);
    webview.postMessage({
      type: MessageType.NAVIGATION_CONTEXT_RESULT,
      requestId: message.requestId,
      documentUri: documentUri.toString(),
      headings: [],
      references,
    });
  } catch (error) {
    fail(`[Navigation Context] Failed to handle request: ${error}`);
    webview.postMessage({
      type: MessageType.NAVIGATION_CONTEXT_RESULT,
      requestId: message.requestId,
      documentUri: documentUri.toString(),
      headings: [],
      references: { outgoing: [], backlinks: [] },
    });
  }
}
/**
 * Handle refresh request from Properties panel.
 * Re-parses the current document for links and updates the graph database.
 */
export async function handleRefreshDocumentLinks(
  _message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): Promise<void> {
  const { document, webview } = ctx;
  const documentUri = document.uri;
  try {
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(documentUri);
    const workspacePath = workspaceFolder?.uri.fsPath;
    if (!workspacePath) {
      webview.postMessage({
        type: MessageType.NAVIGATION_CONTEXT_RESULT,
        documentUri: documentUri.toString(),
        headings: [],
        references: { outgoing: [], backlinks: [] },
      });
      return;
    }
    const db = getWikilinkDatabase(workspacePath);
    if (!db) {
      webview.postMessage({
        type: MessageType.NAVIGATION_CONTEXT_RESULT,
        documentUri: documentUri.toString(),
        headings: [],
        references: { outgoing: [], backlinks: [] },
      });
      return;
    }
    const relPath = path
      .relative(workspacePath, documentUri.fsPath)
      .split(path.sep)
      .join("/");
    const content = document.getText();
    const hash = crypto.createHash("sha256").update(content).digest("hex");
    const parsed = parseDocumentFile(content, relPath);
    const docId = db.upsertDocument(
      relPath,
      parsed.title,
      hash,
      parsed.aliases,
    );
    reindexDocumentLinks(db, docId, parsed.links);
    info(`Refreshed links for ${relPath}: ${parsed.links.length} links found`);
    const references = buildNavigationResponse(db, relPath, workspacePath);
    webview.postMessage({
      type: MessageType.NAVIGATION_CONTEXT_RESULT,
      documentUri: documentUri.toString(),
      headings: [],
      references,
    });
  } catch (error) {
    fail(`Failed to refresh document links: ${error}`);
    webview.postMessage({
      type: MessageType.NAVIGATION_CONTEXT_RESULT,
      documentUri: documentUri.toString(),
      headings: [],
      references: { outgoing: [], backlinks: [] },
    });
  }
}
// HostPlugin manifest — delegates to the existing register function above.
import type { HostPlugin } from "../hostPlugin";
export const plugin: HostPlugin = {
  register(router, ctx) {
    registerFileHandlers(router, ctx.extensionContext);
  },
};
