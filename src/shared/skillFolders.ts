/**
 * skillFolders.ts — parsing of the `agentMarkdown.skillFolders` setting:
 * comma-separated, workspace-relative agent skill folders. Shared by the
 * Markdown skill status (spec 120) and the Skills Library installer
 * (spec 157).
 */

/** Split the comma-separated setting into trimmed, non-empty folder paths. */
export function parseSkillFolders(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((folder) => folder.trim())
    .filter((folder) => folder.length > 0);
}

/**
 * True for a workspace-relative folder that cannot escape the workspace:
 * not absolute (POSIX, UNC or drive-letter) and no `..` segment.
 */
export function isSafeRelativeFolder(folder: string): boolean {
  if (folder.length === 0) return false;
  if (/^[\\/]/.test(folder) || /^[a-zA-Z]:/.test(folder)) return false;
  return !folder.split(/[\\/]/).some((segment) => segment === "..");
}

/** Path segments of a safe folder, dropping empty and `.` segments. */
export function folderSegments(folder: string): string[] {
  return folder
    .split(/[\\/]/)
    .filter((segment) => segment.length > 0 && segment !== ".");
}
