/**
 * Pure vault settings helpers shared by the extension adapter (which reads
 * `getExtensionConfig()`) and the CLI adapter (which reads workspace JSON).
 * Defaults mirror `SETTINGS_REGISTRY` in src/config/settingsRegistry.ts; a
 * test keeps them in sync.
 */

import * as path from "path";
import { PRODUCT } from "../../shared/productIdentity";

/** Matches `flow.indexer.indexedFileTypes`'s default. */
export const DEFAULT_INDEXED_FILE_TYPES =
  ".md, .markdown, .csv, .xlsx, .txt, .html, .htm, .drawio.svg, .bpmn, .dmn, .form, .ofk";

/** Matches `flow.linkGuardian.ignore`'s default. */
export const DEFAULT_LINK_GUARDIAN_IGNORE =
  "docs/site/\n.vitepress/\nnode_modules/\ndist/\nout/\nbuild/\n.opencode/\n.github/\nvendor/";

export const DEFAULT_SKIP_HIDDEN_FOLDERS = true;

export function normalizeGraphFileTypes(raw: string): string[] {
  const seen = new Set<string>();
  return raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((ext) => (ext.startsWith("*.") ? ext.slice(1) : ext))
    .map((ext) => (ext.startsWith(".") ? ext : `.${ext}`))
    .map((ext) => ext.toLowerCase())
    .filter((ext) => {
      if (seen.has(ext)) return false;
      seen.add(ext);
      return true;
    });
}

export function resolveIndexedFileTypes(raw: string | undefined): string[] {
  const fileTypes = normalizeGraphFileTypes(raw ?? DEFAULT_INDEXED_FILE_TYPES);
  return fileTypes.length > 0 ? fileTypes : [".md"];
}

const WORKSPACE_DIRS: readonly string[] = [PRODUCT.workspaceDir];

/** Build-output folders never indexed in any vault (spec 247). */
export const EXCLUDED_BUILD_DIRS: readonly string[] = ["dist", "out", "build"];

/** Path-level exclusion shared by both indexers; hidden-folder setting injected. */
export function isVaultPathExcluded(
  relPath: string,
  skipHiddenFolders: boolean,
): boolean {
  const normalizedPath = relPath.split(path.sep).join("/");
  if (
    normalizedPath === "node_modules" ||
    normalizedPath === ".node_modules" ||
    normalizedPath.startsWith("node_modules/") ||
    normalizedPath.startsWith(".node_modules/") ||
    normalizedPath.includes("/node_modules/") ||
    normalizedPath.includes("/.node_modules/")
  ) {
    return true;
  }
  const segments = normalizedPath.split("/");
  if (segments.some((s) => WORKSPACE_DIRS.includes(s))) return true;
  if (segments.some((s) => EXCLUDED_BUILD_DIRS.includes(s))) return true;
  if (!skipHiddenFolders) return false;
  return normalizedPath
    .split("/")
    .some((segment) => segment.startsWith(".") && segment.length > 1);
}
