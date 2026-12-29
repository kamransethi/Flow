/** Cheap workspace/vault-root detection shared by the CLI and flow doctor. */
import * as fs from "fs";

const VAULT_MARKERS = [".git", ".vscode", ".flow"];

export function isLikelyVaultRoot(
  workspace: string,
  settings: { indexedFileTypes: string[] },
): boolean {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(workspace, { withFileTypes: true });
  } catch {
    return false;
  }
  if (entries.some((entry) => VAULT_MARKERS.includes(entry.name))) return true;
  const exts = settings.indexedFileTypes.map((e) => e.toLowerCase());
  const hasRootFile = entries.some((entry) => {
    if (!entry.isFile()) return false;
    const lower = entry.name.toLowerCase();
    return exts.some((ext) => lower.endsWith(ext));
  });
  if (!hasRootFile) return false;
  // A folder that directly contains other vault roots is a container (repo or
  // parent folder), not one vault; refuse the implicit cwd guess.
  return !entries.some(
    (entry) =>
      entry.isDirectory() &&
      VAULT_MARKERS.some((marker) =>
        fs.existsSync(`${workspace}/${entry.name}/${marker}`),
      ),
  );
}
