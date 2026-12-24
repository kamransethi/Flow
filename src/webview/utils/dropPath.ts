import { extractExplorerDropPaths } from "./explorerDrag";

export interface DroppedPath {
  sourcePath: string;
  fileName: string;
}

type FileLike = File & { path?: string };

export function isImageFileName(fileName: string): boolean {
  return /\.(png|jpe?g|gif|webp|svg|bmp|ico|tiff?)$/i.test(fileName);
}

export function isLikelyFilePath(candidate: string): boolean {
  const value = candidate.trim();
  if (!value) {
    return false;
  }
  return (
    value.startsWith("file://") ||
    value.startsWith("/") ||
    /^[A-Za-z]:[\\/]/.test(value) ||
    value.startsWith("./") ||
    value.startsWith("../")
  );
}

function firstLineOf(text: string): string {
  return (
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line && !line.startsWith("#")) || ""
  );
}

function toDroppedPath(value: string): DroppedPath {
  const normalized = value.startsWith("file://")
    ? decodeURIComponent(value.replace(/^file:\/\//, ""))
    : value;
  const parts = normalized.replace(/\\/g, "/").split("/");
  return {
    sourcePath: normalized,
    fileName: parts[parts.length - 1] || "attachment",
  };
}

/**
 * Resolves the non-image file a drop refers to. Order matters: VS Code's
 * Explorer sets `resourceurls` (and sometimes no usable text/plain), so it is
 * tried first, then URI/text payloads, then real File objects from the OS.
 */
export function extractDroppedFilePath(dt: DataTransfer): DroppedPath | null {
  const explorer = extractExplorerDropPaths(dt).find(
    (file) => !isImageFileName(file.fileName),
  );
  if (explorer) {
    return explorer;
  }

  const candidates = [
    dt.getData("text/uri-list"),
    dt.getData("application/vnd.code.uri-list"),
    dt.getData("text/plain"),
  ];
  for (const text of candidates) {
    const line = firstLineOf(text || "");
    if (line && isLikelyFilePath(line) && !isImageFileName(line)) {
      return toDroppedPath(line);
    }
  }

  const file = (Array.from(dt.files || []) as FileLike[]).find(
    (candidate) =>
      !candidate.type.startsWith("image/") && !isImageFileName(candidate.name),
  );
  if (!file) {
    return null;
  }
  return { sourcePath: file.path || file.name, fileName: file.name };
}
