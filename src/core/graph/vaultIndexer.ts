/**
 * Shared headless indexing loop (ADR 0022): both the VS Code adapter and the
 * CLI hand it the workspace files they discovered and git-filtered. Parsing,
 * hash/mtime skips, transactions, link resolution, pruning and persistence
 * stay identical on every surface.
 */

import * as crypto from "crypto";
import * as fs from "fs";
import type { GraphDatabase } from "./database";
import { isBinaryGraphPath, isGraphImagePath } from "./graphFileTypes";
import { parseDocumentFile, storeDocumentData } from "./indexer";

export interface IndexVaultFile {
  /** Workspace-relative path with `/` separators. */
  relPath: string;
  /** Absolute path on disk. */
  fsPath: string;
}

export interface IndexVaultFilesOptions {
  force?: boolean;
  includeProperties?: boolean;
  /** Called once per file processed, after it is indexed/skipped. */
  onProgress?: (done: number, total: number) => void;
  /** A per-file read/parse failure; indexing continues with the next file. */
  onFileError?: (relPath: string, error: Error) => void;
  /** Between files so a large editor scan yields to the event loop. */
  yieldBetweenFiles?: boolean;
}

export interface IndexVaultFilesResult {
  total: number;
  pruned: number;
}

/** Content + hash for a file; binary graph files are never read. */
export async function readForIndexFile(
  fsPath: string,
  relPath: string,
): Promise<{ content: string; hash: string }> {
  if (isBinaryGraphPath(relPath) || isGraphImagePath(relPath)) {
    const stat = await fs.promises.stat(fsPath);
    return { content: "", hash: `${stat.size}:${stat.mtimeMs}` };
  }
  const content = await fs.promises.readFile(fsPath, "utf-8");
  return {
    content,
    hash: crypto.createHash("sha256").update(content).digest("hex"),
  };
}

const yieldToEventLoop = (): Promise<void> =>
  new Promise((resolve) => setImmediate(resolve));

/**
 * Index `files` into an open database inside one transaction: hash/mtime skip
 * unchanged files, keep going on a bad file, resolve links, prune deleted
 * documents and commit. Does not save to disk; callers call saveNow().
 */
export async function indexVaultFiles(
  db: GraphDatabase,
  _workspacePath: string,
  files: IndexVaultFile[],
  options: IndexVaultFilesOptions = {},
): Promise<IndexVaultFilesResult> {
  const force = options.force === true;
  const includeProperties = options.includeProperties !== false;
  const onDiskPaths = new Set<string>();
  let currentRel = "";

  db.begin();
  if (force) db.clearAllDocuments();
  try {
    for (let i = 0; i < files.length; i++) {
      const { relPath, fsPath } = files[i];
      currentRel = relPath;
      onDiskPaths.add(relPath);
      try {
        if (!force) {
          const indexedAt = db.getDocumentIndexedAt(relPath);
          if (indexedAt > 0) {
            try {
              if ((await fs.promises.stat(fsPath)).mtimeMs <= indexedAt) {
                options.onProgress?.(i + 1, files.length);
                continue;
              }
            } catch {
              // stat failed: fall through to read (which reports the failure)
            }
          }
        }
        const { content, hash } = await readForIndexFile(fsPath, relPath);
        if (!force && db.getDocumentHash(relPath) === hash) {
          options.onProgress?.(i + 1, files.length);
          continue;
        }
        const parsed = parseDocumentFile(content, relPath);
        const docId = db.upsertDocument(
          relPath,
          parsed.title,
          hash,
          parsed.aliases,
        );
        storeDocumentData(db, docId, parsed, includeProperties, relPath);
      } catch (err) {
        options.onFileError?.(
          relPath,
          err instanceof Error ? err : new Error(String(err)),
        );
      }
      options.onProgress?.(i + 1, files.length);
      if (options.yieldBetweenFiles) await yieldToEventLoop();
    }

    db.resolveLinks();
    let pruned = 0;
    if (!force) pruned = db.pruneDeletedDocuments(onDiskPaths);
    db.commit();
    return { total: files.length, pruned };
  } catch (err) {
    const tagged = err instanceof Error ? err : new Error(String(err));
    (tagged as Error & { indexContext?: string }).indexContext =
      currentRel || "<workspace>";
    throw tagged;
  }
}
