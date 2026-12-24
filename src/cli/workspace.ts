/**
 * CLI workspace adapter (ADR 0022): finds the vault, reads the few Flow
 * settings it needs from .vscode/settings.json, and lists candidate files.
 * The engine owns parsing, exclusion semantics, resolution and writes.
 */

import * as fs from "fs";
import * as path from "path";
import {
  parse as parseJsonc,
  printParseErrorCode,
  type ParseError,
} from "jsonc-parser";
import type { VaultEngineConfig } from "../core/graph/engineOptions";
import {
  DEFAULT_INDEXED_FILE_TYPES,
  DEFAULT_LINK_GUARDIAN_IGNORE,
  DEFAULT_SKIP_HIDDEN_FOLDERS,
  isVaultPathExcluded,
  resolveIndexedFileTypes,
} from "../core/graph/vaultConfig";
import type { IndexVaultFile } from "../core/graph/vaultIndexer";

export interface CliSettings extends VaultEngineConfig {
  indexedFileTypesRaw: string;
  indexedFileTypes: string[];
  skipHiddenFolders: boolean;
}

export interface ResolvedWorkspace {
  path: string;
  /** True when neither --workspace nor FLOW_WORKSPACE_PATH was supplied. */
  implicit: boolean;
}

export function resolveWorkspace(
  flag: unknown,
  cwd: string,
  env: NodeJS.ProcessEnv,
): ResolvedWorkspace {
  const explicit =
    (typeof flag === "string" && flag.trim()) ||
    (env.FLOW_WORKSPACE_PATH && env.FLOW_WORKSPACE_PATH.trim()) ||
    "";
  const raw = explicit || cwd;
  const ws = path.resolve(cwd, raw);
  if (!fs.existsSync(ws) || !fs.statSync(ws).isDirectory()) {
    throw new Error(`Workspace not found: ${ws}`);
  }
  return { path: fs.realpathSync(ws), implicit: !explicit };
}

/**
 * Guard for an implicit cwd workspace: refuse to recursively index a directory
 * with no indexed files and no common workspace marker at its root.
 */
const VAULT_MARKERS = [".git", ".vscode", ".flow"];

export function isLikelyVaultRoot(
  workspace: string,
  settings: Pick<CliSettings, "indexedFileTypes">,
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
        fs.existsSync(path.join(workspace, entry.name, marker)),
      ),
  );
}

function settingValue(
  settings: Record<string, unknown>,
  key: string,
  fallback: unknown,
): unknown {
  const value = settings[key];
  return value === undefined ? fallback : value;
}

export function readWorkspaceSettings(
  workspace: string,
  warn?: (message: string) => void,
): CliSettings {
  let settings: Record<string, unknown> = {};
  const settingsPath = path.join(workspace, ".vscode", "settings.json");
  if (fs.existsSync(settingsPath)) {
    try {
      const errors: ParseError[] = [];
      const parsed = parseJsonc(fs.readFileSync(settingsPath, "utf8"), errors, {
        allowTrailingComma: true,
        disallowComments: false,
      });
      if (errors.length > 0) {
        warn?.(
          `Ignoring malformed workspace settings ${settingsPath}: ${errors
            .map((e) => printParseErrorCode(e.error))
            .join(", ")}. Using defaults.`,
        );
      } else if (
        parsed &&
        typeof parsed === "object" &&
        !Array.isArray(parsed)
      ) {
        settings = parsed as Record<string, unknown>;
      } else {
        warn?.(
          `Ignoring workspace settings ${settingsPath}: expected a JSON object. Using defaults.`,
        );
      }
    } catch (err) {
      // Unreadable workspace settings fall back to defaults, like a missing file.
      warn?.(
        `Ignoring unreadable workspace settings ${settingsPath}: ${
          err instanceof Error ? err.message : String(err)
        }. Using defaults.`,
      );
    }
  }
  const indexedFileTypesRaw = String(
    settingValue(
      settings,
      "flow.indexer.indexedFileTypes",
      DEFAULT_INDEXED_FILE_TYPES,
    ),
  );
  return {
    indexedFileTypesRaw,
    indexedFileTypes: resolveIndexedFileTypes(indexedFileTypesRaw),
    skipHiddenFolders: Boolean(
      settingValue(
        settings,
        "flow.indexer.skipHiddenFolders",
        DEFAULT_SKIP_HIDDEN_FOLDERS,
      ),
    ),
    // The CLI cache always stores bodies so search and doc content work on a
    // fresh vault without changing the editor's .vscode/settings.json (spec 216).
    fullTextSearch: true,
    linkGuardianIgnore: String(
      settingValue(
        settings,
        "flow.linkGuardian.ignore",
        DEFAULT_LINK_GUARDIAN_IGNORE,
      ),
    ),
  };
}

/** Workspace files matching the configured extensions, sorted by path. */
export function discoverVaultFiles(
  workspace: string,
  settings: Pick<CliSettings, "indexedFileTypes" | "skipHiddenFolders">,
): IndexVaultFile[] {
  const out: IndexVaultFile[] = [];
  const exts = settings.indexedFileTypes.map((e) => e.toLowerCase());
  const visit = (dir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const abs = path.join(dir, entry.name);
      const rel = path.relative(workspace, abs).split(path.sep).join("/");
      if (isVaultPathExcluded(rel, settings.skipHiddenFolders)) continue;
      if (entry.isDirectory()) {
        visit(abs);
      } else if (entry.isFile()) {
        const lower = entry.name.toLowerCase();
        if (exts.some((ext) => lower.endsWith(ext))) {
          out.push({ relPath: rel, fsPath: abs });
        }
      }
    }
  };
  visit(workspace);
  return out.sort((a, b) => a.relPath.localeCompare(b.relPath));
}
