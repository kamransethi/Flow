/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * flowWikilinkQueries — read-only query functions over the wikilink index.
 *
 * These functions are always-on (independent of the KG feature flag) and are
 * safe to call from any context. All mutations go through flowIndexer or
 * flowInit.
 */

import * as vscode from "vscode";
import {
  buildNoteIndex,
  cleanNoteTarget,
  resolveNote,
} from "../../shared/noteResolution";
import * as path from "path";
import { pathStyleFor } from "../../core/graph/pathStyle";
import type { GraphDatabase } from "../../core/graph/database";
import {
  wikilinkDatabases,
  wikilinkChangeEmitter,
  WikilinkDocument,
  WikilinkBacklinkSummary,
} from "./flowState";

// Re-export shared types so consumers can import them from the standard
// flow/index barrel without knowing about the internal split.
export type { WikilinkDocument, WikilinkBacklinkSummary };

// ── Internal helpers ──────────────────────────────────────────────────────────

/** Returns the fs paths of all open workspace folders. */
export function getOpenWorkspacePaths(): string[] {
  return (vscode.workspace.workspaceFolders ?? []).map(
    (folder) => folder.uri.fsPath,
  );
}

/**
 * Returns all wikilink database contexts scoped to currently open workspace
 * folders. Used by the graph panel to limit the projection to open projects.
 */
export function getScopedProjectionContexts(): Array<{
  workspacePath: string;
  db: GraphDatabase;
}> {
  const openPaths = new Set(getOpenWorkspacePaths());
  return Array.from(wikilinkDatabases.entries())
    .filter(([workspacePath]) => openPaths.has(workspacePath))
    .map(([workspacePath, db]) => ({ workspacePath, db }));
}

// ── Public query API ──────────────────────────────────────────────────────────

export function getWikilinkDatabase(
  workspacePath: string,
): GraphDatabase | undefined {
  return wikilinkDatabases.get(workspacePath);
}

/** @visibleForTesting — inject a pre-built database for unit/integration tests. */
export function _setWikilinkDatabaseForTest(
  workspacePath: string,
  db: GraphDatabase,
): void {
  wikilinkDatabases.set(workspacePath, db);
}

/** @visibleForTesting — remove the injected database after a test. */
export function _deleteWikilinkDatabaseForTest(workspacePath: string): void {
  wikilinkDatabases.delete(workspacePath);
}

/** Get all wikilink documents for a workspace folder (or all folders if omitted). */
export function getWikilinkDocuments(
  workspacePath?: string,
): WikilinkDocument[] {
  const toProcess: Array<[string, GraphDatabase]> = workspacePath
    ? (
        [[workspacePath, wikilinkDatabases.get(workspacePath)!]] as Array<
          [string, GraphDatabase | undefined]
        >
      ).filter((pair): pair is [string, GraphDatabase] => !!pair[1])
    : Array.from(wikilinkDatabases.entries());

  const docs: WikilinkDocument[] = [];
  for (const [folder, db] of toProcess) {
    for (const row of db.getAllDocuments()) {
      const stem = row.path.replace(/\.(?:md|markdown)$/, "");
      // Use the full relative path as identifier (e.g. "workflow/note-orchestration")
      // so [[folder/note]] wikilinks resolve correctly. Basename-only identifiers
      // (e.g. [[note-orchestration]]) are also added in the editor.ts noteIndex
      // handler via the flattened set.
      const identifier = stem;
      docs.push({
        identifier,
        title: row.title || path.basename(stem),
        fsPath: path.join(folder, row.path),
        workspacePath: folder,
        aliases: row.aliases ?? [],
        blocks:
          typeof db.getDocumentBlocks === "function"
            ? db.getDocumentBlocks(row.path)
            : [],
        sections: db.getDocumentHeadings(row.path),
      });
    }
  }
  return docs;
}

/** Get all documents tagged with `tag`, optionally scoped to one workspace folder. */
export function getDocumentsByTag(
  tag: string,
  workspacePath?: string,
): Array<{ fsPath: string; title: string; identifier: string }> {
  const toProcess: Array<[string, GraphDatabase]> = workspacePath
    ? (
        [[workspacePath, wikilinkDatabases.get(workspacePath)!]] as Array<
          [string, GraphDatabase | undefined]
        >
      ).filter((pair): pair is [string, GraphDatabase] => !!pair[1])
    : Array.from(wikilinkDatabases.entries());

  const results: Array<{ fsPath: string; title: string; identifier: string }> =
    [];
  for (const [folder, db] of toProcess) {
    for (const doc of db.getDocsForTag(tag)) {
      results.push({
        fsPath: path.join(folder, doc.path),
        title: doc.title,
        identifier: doc.path.replace(/\.(?:md|markdown)$/, ""),
      });
    }
  }
  return results;
}

/**
 * Resolve a [[identifier]] to an absolute file path within a workspace folder,
 * with the shared note-resolution rule (src/shared/noteResolution.ts) — the
 * same one the index and the AI tools use. `fromFsPath`, the linking file,
 * breaks ties between same-named notes (nearest wins); an ambiguous link still
 * resolves to that nearest note.
 */
export function resolveWikilinkPath(
  identifier: string,
  workspacePath?: string,
  fromFsPath?: string,
): string | undefined {
  const foldersToSearch: Array<[string, GraphDatabase]> = workspacePath
    ? (
        [[workspacePath, wikilinkDatabases.get(workspacePath)!]] as Array<
          [string, GraphDatabase | undefined]
        >
      ).filter((pair): pair is [string, GraphDatabase] => !!pair[1])
    : Array.from(wikilinkDatabases.entries());

  if (!cleanNoteTarget(identifier)) return undefined;

  for (const [folder, db] of foldersToSearch) {
    const p = pathStyleFor(folder, fromFsPath);
    const fromRel =
      fromFsPath && isInside(folder, fromFsPath, p)
        ? p.relative(folder, fromFsPath).split(/[\\/]/).join("/")
        : undefined;
    const resolved = resolveNote(
      buildNoteIndex(db.getAllDocuments()),
      identifier,
      fromRel,
    ).path;
    if (resolved) return p.join(folder, resolved);
  }
  return undefined;
}

function isInside(
  folder: string,
  fsPath: string,
  p: typeof path.posix | typeof path.win32 = pathStyleFor(folder, fsPath),
): boolean {
  const rel = p.relative(folder, fsPath);
  return !!rel && !rel.startsWith("..") && !p.isAbsolute(rel);
}

/** Subscribe to wikilink index changes (file created/modified/deleted). */
export function onWikilinkIndexChange(callback: () => void): vscode.Disposable {
  return wikilinkChangeEmitter.event(callback);
}

/**
 * Get backlinks for an indexed document path in a given workspace.
 */
export function getWikilinkBacklinks(
  relativePath: string,
  workspacePath: string,
  limit: number = 10,
): { total: number; sources: WikilinkBacklinkSummary[] } {
  const db = wikilinkDatabases.get(workspacePath);
  if (!db) {
    return { total: 0, sources: [] };
  }

  const backlinks = db.getBacklinks(relativePath);
  const deduped = new Map<string, WikilinkBacklinkSummary>();
  for (const entry of backlinks) {
    if (!deduped.has(entry.sourcePath)) {
      deduped.set(entry.sourcePath, {
        sourcePath: entry.sourcePath,
        sourceTitle: entry.sourceTitle,
      });
    }
  }

  const all = Array.from(deduped.values());
  return {
    total: all.length,
    sources: all.slice(0, Math.max(0, limit)),
  };
}
