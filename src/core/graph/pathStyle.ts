import * as path from "path";

/**
 * Pure path operations that work for both native Windows paths and
 * POSIX-style paths (as written in markdown and in cross-platform tests).
 * The flavour is chosen from the shape of the paths themselves, so a POSIX
 * workspace stays POSIX everywhere and a Windows workspace uses `path.win32`.
 */
export function pathStyleFor(
  ...samples: Array<string | undefined>
): typeof path.posix | typeof path.win32 {
  for (const s of samples) {
    if (!s) continue;
    if (s.startsWith("/") && !s.startsWith("//")) return path.posix;
    if (/^[a-zA-Z]:[\\/]/.test(s) || s.startsWith("\\\\")) return path.win32;
  }
  return process.platform === "win32" ? path.win32 : path.posix;
}

/** Normalize both separators for comparisons, keeping the original casing. */
export function slashNormalized(p: string): string {
  return p.replace(/\\/g, "/").replace(/\/+$/, "");
}
