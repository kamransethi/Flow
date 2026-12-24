/**
 * CLI cache/freshness adapter around the shared engine (ADR 0022). The CLI
 * keeps its cache under getCliStorageRoot(), separate from the editor's
 * storage, and reindexes through the same GraphDatabase/parser/codec.
 */

import * as fs from "fs";
import { GraphDatabase } from "../core/graph/database";
import { indexVaultFiles } from "../core/graph/vaultIndexer";
import { readGraphSnapshot, readSearchBodies } from "../core/graph/load";
import {
  resolveGraphJsonPath,
  resolveSearchJsonPath,
} from "../core/graph/storagePaths";
import type {
  VaultEngineOptions,
  VaultEngineLog,
} from "../core/graph/engineOptions";
import type { GraphSnapshot } from "../core/graph/types";
import { discoverVaultFiles, type CliSettings } from "./workspace";

export interface CliVaultState {
  graph: GraphSnapshot;
  bodies: Record<string, string>;
}

function engineOptionsFor(
  settings: CliSettings,
  storageRoot: string,
  log: VaultEngineLog | undefined,
): VaultEngineOptions {
  return {
    getConfig: () => ({
      fullTextSearch: settings.fullTextSearch,
      linkGuardianIgnore: settings.linkGuardianIgnore,
    }),
    log,
    storageRoot,
  };
}

/**
 * True when graph.json already describes exactly the discovered files and
 * every document's indexed timestamp is at least its file mtime, with matching
 * settings. Deletions/new files, edits and setting changes all invalidate it.
 */
function isFresh(
  workspace: string,
  settings: CliSettings,
  storageRoot: string,
): boolean {
  const graphPath = resolveGraphJsonPath(workspace, storageRoot);
  if (!fs.existsSync(graphPath)) return false;
  let graph: GraphSnapshot;
  try {
    graph = readGraphSnapshot(graphPath);
  } catch {
    return false;
  }
  if ((graph.linkGuardianIgnore ?? "") !== settings.linkGuardianIgnore) {
    return false;
  }
  const searchExists = fs.existsSync(
    resolveSearchJsonPath(workspace, storageRoot),
  );
  if (settings.fullTextSearch !== searchExists) return false;

  const files = discoverVaultFiles(workspace, settings);
  const keys = Object.keys(graph.documents);
  if (keys.length !== files.length) return false;
  for (const file of files) {
    const doc = graph.documents[file.relPath];
    if (!doc) return false;
    const indexedMs = Date.parse(doc.indexed);
    if (!Number.isFinite(indexedMs)) return false;
    try {
      if (fs.statSync(file.fsPath).mtimeMs > indexedMs) return false;
    } catch {
      return false;
    }
  }
  return true;
}

export async function ensureIndexed(
  workspace: string,
  settings: CliSettings,
  storageRoot: string,
  options: { force?: boolean; log?: VaultEngineLog } = {},
): Promise<boolean> {
  if (!options.force && isFresh(workspace, settings, storageRoot)) return false;
  const engineOptions = engineOptionsFor(settings, storageRoot, options.log);
  const db = new GraphDatabase(engineOptions);
  await db.open(workspace);
  try {
    await indexVaultFiles(
      db,
      workspace,
      discoverVaultFiles(workspace, settings),
      {
        force: options.force === true,
        includeProperties: true,
        onFileError: (_rel, err) =>
          options.log?.("warn", "[Flow][CLI]", err.message),
      },
    );
    db.saveNow();
  } finally {
    db.close();
  }
  return true;
}

export function readVaultState(
  workspace: string,
  storageRoot: string,
): CliVaultState {
  return {
    graph: readGraphSnapshot(resolveGraphJsonPath(workspace, storageRoot)),
    bodies: readSearchBodies(resolveSearchJsonPath(workspace, storageRoot)),
  };
}
