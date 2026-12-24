/**
 * Recognises clipboard text that is a list of file paths, as produced by the
 * Explorer's "Copy Path" and "Copy Relative Path". Pure and shared: the webview
 * uses it as a cheap pre-filter before asking the host, and the host uses it to
 * validate what the webview sent.
 */

/** Most paths one paste may resolve; a longer list is treated as plain text. */
export const MAX_PASTED_PATHS = 50;

const MAX_PATH_LENGTH = 1024;

const WINDOWS_ABSOLUTE = /^([A-Za-z]:[\\/]|\\\\)/;
const BARE_FILE_NAME = /^[^/\\]+\.[A-Za-z0-9]{1,10}$/;
// Characters no file name may hold on Windows; they mark code and prose.
const INVALID_NAME_CHARS = /[<>|*?"]/;
const URL_SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:\/\//;

export const IMAGE_FILE_PATTERN = /\.(png|jpe?g|gif|webp|svg|bmp|ico|tiff?)$/i;

export function isImagePath(value: string): boolean {
  return IMAGE_FILE_PATTERN.test(value);
}

function stripQuotes(line: string): string {
  const match = /^(["'])(.*)\1$/.exec(line);
  return match ? match[2] : line;
}

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function isPathLike(line: string): boolean {
  if (line.length > MAX_PATH_LENGTH || hasControlChar(line)) return false;
  if (INVALID_NAME_CHARS.test(line)) return false;
  if (line.startsWith("file://")) return true;
  if (URL_SCHEME.test(line)) return false;
  if (line.startsWith("/") || WINDOWS_ABSOLUTE.test(line)) return true;
  if (line.includes("/") || line.includes("\\")) return true;
  return BARE_FILE_NAME.test(line);
}

/**
 * The paths in `text` (one per line), or `null` when any non-empty line is not
 * path-like. A paragraph of prose never matches because prose lines rarely hold
 * a slash and end in an extension.
 */
export function parsePastedPathList(text: string): string[] | null {
  if (!text || text.length > MAX_PASTED_PATHS * (MAX_PATH_LENGTH + 2)) {
    return null;
  }
  const lines = text
    .split(/\r?\n/)
    .map((line) => stripQuotes(line.trim()))
    .filter((line) => line.length > 0);
  if (lines.length === 0 || lines.length > MAX_PASTED_PATHS) return null;
  return lines.every(isPathLike) ? lines : null;
}
