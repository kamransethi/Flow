/**
 * Author: Flux Software
 *
 * Path resolution utilities for the markdown editor.
 * All functions are pure (no class instance / `this` dependency) for testability.
 */

import * as vscode from "vscode";
import * as path from "path";
import * as fs from "fs";
import * as os from "os";
import { toErrorMessage } from "../../shared/errorUtils";
import { formatLinkDisplay } from "../../shared/formatters";
import { pathStyleFor } from "../../core/graph/pathStyle";

/** Callback used by functions that need a configuration value. */
export type ConfigGetter = <T>(key: string, defaultValue: T) => T;

/** Anything with a document URI: a TextDocument or a custom document model. */
export interface LinkDocument {
  readonly uri: vscode.Uri;
}

// ---------------------------------------------------------------------------
// Document / workspace path helpers
// ---------------------------------------------------------------------------

/**
 * Get the document directory for file-based documents, or workspace folder for untitled files.
 * Returns null if document is untitled and has no workspace.
 */
export function getDocumentDirectory(document: LinkDocument): string | null {
  if (document.uri.scheme === "file") {
    return path.dirname(document.uri.fsPath);
  }
  if (
    vscode.workspace.workspaceFolders &&
    vscode.workspace.workspaceFolders.length > 0
  ) {
    return vscode.workspace.workspaceFolders[0].uri.fsPath;
  }
  const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
  if (workspaceFolder) {
    return workspaceFolder.uri.fsPath;
  }
  return null;
}

/**
 * Get the workspace folder path that contains the document, when available.
 * For untitled documents, falls back to the first workspace folder.
 */
export function getWorkspaceFolderPath(
  document: vscode.TextDocument,
): string | null {
  const direct = vscode.workspace.getWorkspaceFolder(document.uri);
  if (direct) {
    return direct.uri.fsPath;
  }

  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) {
    return null;
  }

  if (document.uri.scheme === "untitled") {
    return folders[0].uri.fsPath;
  }

  if (document.uri.scheme === "file") {
    const docPath = document.uri.fsPath;
    const containing = [...folders]
      .sort((a, b) => b.uri.fsPath.length - a.uri.fsPath.length)
      .find(
        (folder) =>
          docPath === folder.uri.fsPath ||
          docPath.startsWith(folder.uri.fsPath + path.sep),
      );
    return containing?.uri.fsPath ?? null;
  }

  return null;
}

// ---------------------------------------------------------------------------
// Image base-path helpers
// ---------------------------------------------------------------------------

/**
 * Get base path for resolving existing markdown image links.
 * Returns document directory if available, otherwise home directory.
 */
export function getImageBasePath(document: vscode.TextDocument): string | null {
  const docDir = getDocumentDirectory(document);
  if (docDir) {
    return docDir;
  }
  return os.homedir();
}

/**
 * Get the base directory where new images should be saved.
 * Separate from `getImageBasePath` (resolution) — this respects the `mediaPathBase` setting.
 */
export function getImageStorageBasePath(
  document: vscode.TextDocument,
  getConfig: ConfigGetter,
): string | null {
  const mediaPathBase = getConfig<string>(
    "mediaPathBase",
    "relativeToDocument",
  );

  if (document.uri.scheme === "untitled") {
    return getWorkspaceFolderPath(document) ?? getImageBasePath(document);
  }

  if (mediaPathBase === "sameNameFolder") {
    const docPath = document.uri.fsPath;
    const docDir = path.dirname(docPath);
    const ext = path.extname(docPath);
    const baseName = path.basename(docPath, ext);
    return path.join(docDir, baseName);
  }

  if (mediaPathBase === "workspaceFolder") {
    return getWorkspaceFolderPath(document) ?? getImageBasePath(document);
  }

  // Default: relativeToDocument
  return (
    getDocumentDirectory(document) ??
    getWorkspaceFolderPath(document) ??
    os.homedir()
  );
}

/**
 * Get the resolved target folder for saving media.
 * Returns the absolute *folder* path where the media file will be placed.
 */
export function resolveMediaTargetFolder(
  document: vscode.TextDocument,
  requestedFolder: string,
  getConfig: ConfigGetter,
): string | null {
  const mediaPathBase = getConfig<string>(
    "mediaPathBase",
    "relativeToDocument",
  );

  if (
    mediaPathBase === "sameNameFolder" ||
    requestedFolder === "__sameNameFolder__"
  ) {
    const docPath = document.uri.fsPath;
    if (document.uri.scheme !== "file") {
      return path.join(os.homedir(), "media");
    }
    const p = pathStyleFor(docPath);
    const docDir = p.dirname(docPath);
    const ext = p.extname(docPath);
    const baseName = p.basename(docPath, ext);
    return p.join(docDir, baseName);
  }

  const saveBasePath = getImageStorageBasePath(document, getConfig);
  if (!saveBasePath) return null;
  return pathStyleFor(saveBasePath, requestedFolder).join(
    saveBasePath,
    requestedFolder,
  );
}

/** The folder the file pickers list as "Attachments" for a document. */
export interface MediaListingFolder {
  /** Absolute folder path, or null (untitled / non-file document, no root). */
  folder: string | null;
  /** The folder is shared by many notes (`workspaceFolder` base). */
  shared: boolean;
}

/**
 * Media folder shown as "Attachments" in the file pickers (spec 173):
 * - sameNameFolder: `<docDir>/<docBaseName>/`
 * - relativeToDocument: `<docDir>/<mediaPath>/`
 * - workspaceFolder: `<workspaceRoot>/<mediaPath>/` (shared)
 * Untitled and non-file documents have none.
 */
export function resolveMediaListingFolder(
  document: vscode.TextDocument,
  getConfig: ConfigGetter,
): MediaListingFolder {
  if (document.uri.scheme !== "file") return { folder: null, shared: false };
  const mediaPathBase = getConfig<string>(
    "mediaPathBase",
    "relativeToDocument",
  );
  const mediaPath = getConfig<string>("mediaPath", "media");
  const docPath = document.uri.fsPath;
  const p = pathStyleFor(docPath);
  const docDir = p.dirname(docPath);

  if (mediaPathBase === "workspaceFolder") {
    const root = getWorkspaceFolderPath(document);
    return {
      folder: root ? pathStyleFor(root, mediaPath).join(root, mediaPath) : null,
      shared: true,
    };
  }
  if (mediaPathBase === "relativeToDocument") {
    return { folder: p.join(docDir, mediaPath), shared: false };
  }
  const baseName = p.basename(docPath, p.extname(docPath));
  return { folder: p.join(docDir, baseName), shared: false };
}

// ---------------------------------------------------------------------------
// Relative-path prefix helpers
// ---------------------------------------------------------------------------

/**
 * Ensure a path starts with a relative prefix (`./ ` or `../`).
 * Absolute paths and already-prefixed paths are returned unchanged.
 */
export function ensureRelativePrefix(p: string): string {
  if (!p || p.startsWith("./") || p.startsWith("../") || path.isAbsolute(p)) {
    return p;
  }
  return `./${p}`;
}

/**
 * Resolves a potentially-relative image path to an absolute filesystem path.
 * Returns null if the resolved file does not exist.
 */
export function resolveImageAbsolutePath(
  documentFsPath: string,
  rawPath: string,
): string | null {
  if (!documentFsPath || !rawPath) return null;
  if (path.isAbsolute(rawPath)) return fs.existsSync(rawPath) ? rawPath : null;
  const resolved = path.resolve(path.dirname(documentFsPath), rawPath);
  return fs.existsSync(resolved) ? resolved : null;
}

// ---------------------------------------------------------------------------
// Path validation helpers
// ---------------------------------------------------------------------------

/**
 * Check if relative path is valid (doesn't contain absolute path).
 * Works on both Windows and Mac/Linux.
 */
export function isValidRelativePath(relativePath: string): boolean {
  const windowsAbsolutePattern = /[a-zA-Z]:/;
  const unixAbsolutePattern = /^\/[^/]/;

  return (
    !windowsAbsolutePattern.test(relativePath) &&
    !unixAbsolutePattern.test(relativePath) &&
    !path.isAbsolute(relativePath)
  );
}

/**
 * Check if source is within workspace/document directory (cross-platform).
 */
export function isWithinWorkspace(
  sourcePath: string,
  basePath: string,
): boolean {
  const normalizedSource = path.normalize(sourcePath);
  const normalizedBase = path.normalize(basePath);

  const sourceLower =
    process.platform === "win32"
      ? normalizedSource.toLowerCase()
      : normalizedSource;
  const baseLower =
    process.platform === "win32"
      ? normalizedBase.toLowerCase()
      : normalizedBase;

  return (
    sourceLower.startsWith(baseLower + path.sep) || sourceLower === baseLower
  );
}

/**
 * Get relative path from workspace root, using forward slashes for markdown compatibility.
 */
export function getRelativePath(
  fileUri: vscode.Uri,
  workspaceUri: vscode.Uri,
): string {
  const filePath = fileUri.fsPath;
  const workspacePath = workspaceUri.fsPath;

  if (filePath.startsWith(workspacePath)) {
    let relative = path.relative(workspacePath, filePath);
    relative = relative.replace(/\\/g, "/");
    return relative;
  }

  return path.basename(filePath);
}

// ---------------------------------------------------------------------------
// File-name helpers
// ---------------------------------------------------------------------------

/**
 * Format a file name for display in a link label.
 * E.g. "my_doc.pdf" → "My Doc (.pdf)"
 *
 * Delegates to the shared `formatLinkDisplay` (also used by the webview side
 * via `formatFileLinkLabel` in `webview/utils/fileLinks.ts`) so both sides of
 * the extension use a single implementation of this formatting rule.
 */
export function formatFileLinkLabel(fileName: string): string {
  return formatLinkDisplay(fileName.trim()) || "Attachment";
}

// ---------------------------------------------------------------------------
// File-system helpers
// ---------------------------------------------------------------------------

/**
 * Resolve a document-relative or workspace-relative path to a VS Code URI.
 *
 * Handles angle-bracket wrapping (`<./file.md>`), URL encoding (`%20`), and
 * the `./` prefix. Tries the document directory first, then workspace root.
 * Returns null if the file cannot be found at either location.
 */
export async function resolveLocalUri(
  rawPath: string,
  document: vscode.TextDocument,
): Promise<vscode.Uri | null> {
  const result = await resolveLocalUriWithStat(rawPath, document);
  return result?.uri ?? null;
}

/**
 * Normalise a markdown link href into a bare filesystem-relative path.
 *
 * Order matters:
 *  1. strip surrounding `<...>` angle brackets (autolink form)
 *  2. strip the `#fragment` (section anchor) — done BEFORE decoding so an
 *     encoded `%23` that is a literal `#` in the filename is not mistaken
 *     for an anchor separator
 *  3. URL-decode (`%20` → space), guarding against malformed escapes
 *  4. strip a leading `./`
 *
 * Both `file.md#heading` (anchors) and `My%20File.md` (encoded spaces) must
 * resolve to a real file, which is why every step lives in one place.
 */
export function normalizeLinkTargetPath(rawPath: string): string {
  let p =
    rawPath.startsWith("<") && rawPath.endsWith(">")
      ? rawPath.slice(1, -1)
      : rawPath;

  // Strip the section anchor before decoding (see doc comment).
  const hashIndex = p.indexOf("#");
  if (hashIndex !== -1) p = p.slice(0, hashIndex);

  try {
    p = decodeURIComponent(p);
  } catch {
    // Malformed percent-escape — fall back to the undecoded path rather than
    // throwing, so resolution can still attempt the literal name.
  }

  if (p.startsWith("./")) p = p.slice(2);
  return p;
}

/**
 * Extract the `#fragment` (section-anchor slug) from a markdown link href.
 *
 * Returns the slug WITHOUT the leading `#`, or `""` when there is no fragment.
 * This is the complement of `normalizeLinkTargetPath` (which strips the same
 * fragment): together they split an href like `CHANGE-RECIPES.md#recipe-7`
 * into its file path (`CHANGE-RECIPES.md`) and anchor slug (`recipe-7`).
 */
export function extractLinkFragment(rawPath: string): string {
  const withoutBrackets =
    rawPath.startsWith("<") && rawPath.endsWith(">")
      ? rawPath.slice(1, -1)
      : rawPath;
  const hashIndex = withoutBrackets.indexOf("#");
  return hashIndex >= 0 ? withoutBrackets.slice(hashIndex + 1) : "";
}

/**
 * Like `resolveLocalUri` but returns the `FileStat` alongside the `Uri`, so
 * callers that need both (e.g. to distinguish files from directories) reuse
 * the single stat call instead of issuing a second one.
 */
export async function resolveLocalUriWithStat(
  rawPath: string,
  document: LinkDocument,
): Promise<{ uri: vscode.Uri; stat: vscode.FileStat } | null> {
  // Normalise: strip angle brackets, strip #fragment, URL-decode, remove ./
  const p = normalizeLinkTargetPath(rawPath);

  // 1. Document-relative
  const docDir = getDocumentDirectory(document);
  if (docDir) {
    const candidate = vscode.Uri.file(path.resolve(docDir, p));
    const s = await tryStat(candidate);
    if (s) return { uri: candidate, stat: s };
  }

  // 2. Workspace root fallback
  const wsFolder = vscode.workspace.workspaceFolders?.[0];
  if (wsFolder) {
    const candidate = vscode.Uri.file(path.resolve(wsFolder.uri.fsPath, p));
    const s = await tryStat(candidate);
    if (s) return { uri: candidate, stat: s };
  }

  return null;
}

/**
 * Check whether a file exists at the given URI.
 * Returns false for ENOENT/FileNotFound; re-throws unknown errors.
 */
export async function resolveUniqueFilePath(
  directory: string,
  desiredFilename: string,
  errorPrefix: string,
): Promise<{ filePath: string; fileUri: vscode.Uri }> {
  const parsedName = path.parse(desiredFilename);
  const baseFilename = parsedName.name || "image";
  const extension = parsedName.ext || "";
  let finalFilename = desiredFilename;
  let filePath = path.join(directory, finalFilename);
  let fileUri = vscode.Uri.file(filePath);
  if (await fileExists(fileUri)) {
    let foundAvailableName = false;
    for (let suffix = 2; suffix < 1000; suffix += 1) {
      finalFilename = `${baseFilename}-${suffix}${extension}`;
      filePath = path.join(directory, finalFilename);
      fileUri = vscode.Uri.file(filePath);
      if (!(await fileExists(fileUri))) {
        foundAvailableName = true;
        break;
      }
    }
    if (!foundAvailableName) {
      throw new Error(
        `${errorPrefix}: too many existing files matching "${baseFilename}-N${extension}"`,
      );
    }
  }
  return { filePath, fileUri };
}

export async function fileExists(uri: vscode.Uri): Promise<boolean> {
  return (await tryStat(uri)) !== null;
}

/** Returns FileStat if the URI exists, null for ENOENT/FileNotFound. */
async function tryStat(uri: vscode.Uri): Promise<vscode.FileStat | null> {
  try {
    return await vscode.workspace.fs.stat(uri);
  } catch (error) {
    const message = toErrorMessage(error);
    if (message.includes("ENOENT") || message.includes("FileNotFound")) {
      return null;
    }
    throw error;
  }
}

/**
 * Generate a unique file URI by appending `-2`, `-3`, etc. if the target already exists.
 */
export async function createUniqueTargetFile(
  directoryUri: vscode.Uri,
  fileName: string,
): Promise<vscode.Uri> {
  const parsed = path.parse(fileName);
  let candidate = vscode.Uri.joinPath(
    directoryUri,
    `${parsed.name}${parsed.ext}`,
  );

  const exists = async (uri: vscode.Uri): Promise<boolean> => {
    try {
      await vscode.workspace.fs.stat(uri);
      return true;
    } catch {
      return false;
    }
  };

  if (!(await exists(candidate))) {
    return candidate;
  }

  for (let suffix = 2; suffix < 1000; suffix += 1) {
    candidate = vscode.Uri.joinPath(
      directoryUri,
      `${parsed.name}-${suffix}${parsed.ext}`,
    );
    if (!(await exists(candidate))) {
      return candidate;
    }
  }

  throw new Error(`Too many files named ${fileName} in attachments folder.`);
}
