/**
 * Detects drags that originate from VS Code's own Explorer (or other
 * internal tree/list views — Open Editors, Outline, etc.) as opposed to a
 * drag from the OS file manager (Finder / Windows Explorer).
 *
 * VS Code's internal tree/list drag controller sets a private DataTransfer
 * type — `resourceurls` — for same-window drags. OS-level drags from
 * Finder/Windows Explorer never set it; they only carry `Files` / a real
 * `text/uri-list`. This is the only reliable signal inside a sandboxed
 * webview to tell the two apart.
 *
 * ⚠️ The exact type name is VS Code's known internal constant
 * (`DataTransfers.RESOURCES`) but has not been empirically re-verified for
 * this webview context. If it turns out to differ, `isVscodeExplorerDrag`
 * will simply always report `false` — drop targets built on top of it fail
 * safe (dragging from the Explorer will show "Not supported" instead of
 * linking) rather than misidentifying an OS drag as internal.
 */

const EXPLORER_DRAG_TYPE = "resourceurls";

export interface ExplorerDropFile {
  sourcePath: string;
  fileName: string;
}

/** True if `dt` carries VS Code's internal same-window drag format. */
export function isVscodeExplorerDrag(
  dt: DataTransfer | null | undefined,
): boolean {
  if (!dt) return false;
  const types = Array.from(dt.types || []);
  return types.some((t) => t.toLowerCase() === EXPLORER_DRAG_TYPE);
}

function parseFileUri(uri: string): ExplorerDropFile | null {
  if (!uri.startsWith("file://")) return null;
  const decodedPath = decodeURIComponent(uri.replace(/^file:\/\//, ""));
  const normalized = decodedPath.replace(/\\/g, "/");
  const parts = normalized.split("/");
  const fileName = parts[parts.length - 1] || normalized;
  return { sourcePath: decodedPath, fileName };
}

/**
 * Extract the file(s) referenced by an internal VS Code Explorer drag.
 * Returns an empty array for anything that isn't recognized as an
 * internal drag (see `isVscodeExplorerDrag`).
 */
export function extractExplorerDropPaths(
  dt: DataTransfer | null | undefined,
): ExplorerDropFile[] {
  if (!isVscodeExplorerDrag(dt)) return [];

  let uris: string[] = [];
  const raw = dt!.getData(EXPLORER_DRAG_TYPE);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        uris = parsed.filter((v): v is string => typeof v === "string");
      }
    } catch {
      uris = raw
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
    }
  }

  if (uris.length === 0) {
    const uriList = dt!.getData("text/uri-list") || "";
    uris = uriList
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  }

  const files: ExplorerDropFile[] = [];
  for (const uri of uris) {
    const parsed = parseFileUri(uri);
    if (parsed) files.push(parsed);
  }
  return files;
}
