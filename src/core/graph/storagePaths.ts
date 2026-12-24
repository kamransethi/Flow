/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * Centralized storage path definitions for Flow JSON files.
 * Single source of truth for workspace storage locations.
 */

import * as path from "path";
import * as os from "os";
import * as crypto from "crypto";
import * as fs from "fs/promises";
import * as fsSync from "fs";
import { PRODUCT } from "../../shared/productIdentity";

/**
 * Workspace folder name. Graph, search and cache JSON do NOT live in it: they
 * are written under `getGlobalStorageRoot()` (see `getWorkspaceStorageDir`), so
 * renaming this constant relocates no stored data. It is only the path suffix
 * the MCP server strips to recover a workspace root from a graph.json path.
 */
export const WORKSPACE_DIR_NAME = PRODUCT.workspaceDir;

/** Shared storage folder within the workspace context root. */
export const STORAGE_ROOT_DIR_NAME = "storage";

/** Root directory name for all Flow data within a workspace. */
export const STORAGE_DIR_NAME = "flow";

/** Full relative path: `.flow/storage/flow` */
export const FLOW_STORAGE_PATH = path.join(
  WORKSPACE_DIR_NAME,
  STORAGE_ROOT_DIR_NAME,
  STORAGE_DIR_NAME,
);

export interface FlowHomeInputs {
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  home?: string;
}

/**
 * The one per-user Flow home: `%LOCALAPPDATA%\.flow`,
 * `~/Library/Application Support/.flow` or `$XDG_DATA_HOME/.flow`.
 * Shared by every editor and the MCP server, so it is neither
 * `globalStorageUri` nor `~/Documents`. Every Flow path derives from it.
 * Lives here because the MCP server may import only
 * src/core/graph/ and src/shared/.
 */
export function getFlowHomeDir(inputs: FlowHomeInputs = {}): string {
  const platform = inputs.platform ?? process.platform;
  const env = inputs.env ?? process.env;
  const home = inputs.home ?? os.homedir();
  // path.win32 / path.posix so the result is right for the target platform
  // even when computed (in tests) on another one.
  if (platform === "win32") {
    const local =
      env.LOCALAPPDATA && env.LOCALAPPDATA.trim() !== ""
        ? env.LOCALAPPDATA
        : path.win32.join(home, "AppData", "Local");
    return path.win32.join(local, ".flow");
  }
  if (platform === "darwin") {
    return path.posix.join(home, "Library", "Application Support", ".flow");
  }
  const data =
    env.XDG_DATA_HOME && env.XDG_DATA_HOME.trim() !== ""
      ? env.XDG_DATA_HOME
      : path.posix.join(home, ".local", "share");
  return path.posix.join(data, ".flow");
}

/**
 * Root for per-workspace graph folders and the shared JSON caches:
 * `<flow home>/storage`, a subfolder so a workspace named like a Flow home
 * entry (`bin`, `python`, `plugins`) cannot collide with it. Tests redirect it
 * with `FLOW_STORAGE_ROOT_OVERRIDE`.
 */
export function getGlobalStorageRoot(): string {
  if (process.env.FLOW_STORAGE_ROOT_OVERRIDE) {
    return process.env.FLOW_STORAGE_ROOT_OVERRIDE;
  }
  return path.join(getFlowHomeDir(), "storage");
}

/**
 * Cache root owned by the CLI (ADR 0022), separate from the extension's
 * storage so an open editor and a CLI process never race on graph.json.
 * Tests that set FLOW_STORAGE_ROOT_OVERRIDE stay isolated automatically.
 */
export function getCliStorageRoot(): string {
  const override = process.env.FLOW_CLI_STORAGE_ROOT_OVERRIDE;
  if (override) return override;
  if (process.env.FLOW_STORAGE_ROOT_OVERRIDE) {
    return path.join(process.env.FLOW_STORAGE_ROOT_OVERRIDE, "cli");
  }
  return path.join(getFlowHomeDir(), "cli-storage");
}

/**
 * Machine-local state (spec 153 B5), such as the editor context: the Flow
 * home itself. Tests redirect it with `FLOW_STORAGE_ROOT_OVERRIDE`.
 */
export function getLocalStateRoot(): string {
  if (process.env.FLOW_STORAGE_ROOT_OVERRIDE) {
    return path.join(process.env.FLOW_STORAGE_ROOT_OVERRIDE, "local-state");
  }
  return getFlowHomeDir();
}

function normaliseWorkspacePath(workspacePath: string): string {
  return /^[A-Za-z]:[\\/]/.test(workspacePath)
    ? workspacePath[0].toLowerCase() + workspacePath.slice(1)
    : workspacePath;
}

/**
 * Generate a deterministic hash of the workspace path. A Windows drive letter
 * is lower-cased first (VS Code reports `c:\`, MCP clients send `C:\`), so
 * both resolve the same folder (spec 153 B6). Only used to disambiguate two
 * workspaces that share a folder name.
 */
export function getWorkspaceHash(workspacePath: string): string {
  return crypto
    .createHash("sha256")
    .update(normaliseWorkspacePath(workspacePath))
    .digest("hex")
    .slice(0, 16);
}

/** File inside a storage folder recording which workspace path owns it. */
const OWNER_MARKER = ".workspace";

function readOwner(dir: string): string | undefined {
  try {
    return fsSync.readFileSync(path.join(dir, OWNER_MARKER), "utf8").trim();
  } catch {
    return undefined;
  }
}

/**
 * Folder for a workspace under `root`: just `<workspace-name>`. If another
 * workspace path already owns that name (its `.workspace` marker differs),
 * `<workspace-name>-<hash>` keeps the two apart. Pure read; ownership is
 * recorded by `claimWorkspaceDir`.
 */
export function resolveWorkspaceDirUnder(
  root: string,
  workspacePath: string,
): string {
  const name = path.basename(workspacePath) || "default";
  const plain = path.join(root, name);
  const owner = readOwner(plain);
  if (owner === undefined || owner === normaliseWorkspacePath(workspacePath)) {
    return plain;
  }
  return path.join(root, `${name}-${getWorkspaceHash(workspacePath)}`);
}

/** Create `dir` and record `workspacePath` as its owner (idempotent). */
export function claimWorkspaceDir(dir: string, workspacePath: string): void {
  fsSync.mkdirSync(dir, { recursive: true });
  if (readOwner(dir) === undefined) {
    fsSync.writeFileSync(
      path.join(dir, OWNER_MARKER),
      normaliseWorkspacePath(workspacePath),
    );
  }
}

/**
 * Resolve the centralized subfolder for a specific workspace: `<workspace-name>`
 * (see `resolveWorkspaceDirUnder` for the name-clash fallback).
 */
export function getWorkspaceStorageDir(
  workspacePath: string,
  storageRoot: string = getGlobalStorageRoot(),
): string {
  return resolveWorkspaceDirUnder(storageRoot, workspacePath);
}

/**
 * Resolve the full path to graph.json for the given workspace root.
 * @param workspacePath - Absolute path to the workspace root folder.
 * @param storageRoot - Optional cache root (CLI passes getCliStorageRoot()).
 */
export function resolveGraphJsonPath(
  workspacePath: string,
  storageRoot?: string,
): string {
  return path.join(
    getWorkspaceStorageDir(workspacePath, storageRoot),
    "graph.json",
  );
}

/**
 * Resolve the full path to search.json for the given workspace root.
 * @param workspacePath - Absolute path to the workspace root folder.
 * @param storageRoot - Optional cache root (CLI passes getCliStorageRoot()).
 */
export function resolveSearchJsonPath(
  workspacePath: string,
  storageRoot?: string,
): string {
  return path.join(
    getWorkspaceStorageDir(workspacePath, storageRoot),
    "search.json",
  );
}

/**
 * Read a JSON cache file under `getGlobalStorageRoot()`, returning
 * `emptyShape` if the file is absent, unreadable, or fails `isValid`.
 *
 * Callers keep their own type-specific `isValid` shape-guard.
 *
 * Uses plain `fs/promises` (not `vscode.workspace.fs`) deliberately: this
 * module never imports `vscode` — and
 * `getGlobalStorageRoot()` is always a real OS path, never a virtual/remote
 * workspace URI, so `fs/promises` is correct here regardless of caller.
 */
export async function readJsonCacheFile<T>(
  filename: string,
  emptyShape: T,
  isValid?: (parsed: unknown) => boolean,
): Promise<T> {
  const filePath = path.join(getGlobalStorageRoot(), filename);
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (!isValid || isValid(parsed)) {
      return parsed as T;
    }
  } catch {
    // File absent or malformed — caller gets the empty shape.
  }
  return emptyShape;
}

/** Write a JSON cache file under `getGlobalStorageRoot()`, creating the directory if needed. */
export async function writeJsonCacheFile<T>(
  filename: string,
  data: T,
): Promise<void> {
  const root = getGlobalStorageRoot();
  const filePath = path.join(root, filename);
  await fs.mkdir(root, { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), "utf8");
}
