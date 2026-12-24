/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * flowCallbacks — progress/error callbacks and the indexer/graph callback
 * objects used by webview panels and the status bar.
 */

import * as fs from "fs";
import { _state, ProgressState } from "./flowState";
import { fullIndex } from "./flowIndexer";

// Re-export ProgressState so consumers can import it from the barrel.
export type { ProgressState };

/** Returns a snapshot copy of the current progress state. Safe to call from any module. */
export function getProgressState(): ProgressState {
  return { ..._state.progressState };
}

/** Register a callback to be invoked when indexing throws an unrecoverable error. */
export function setErrorCallback(cb: (errorMessage: string) => void): void {
  _state.onError = cb;
}

export function setProgressPushCallback(cb: () => void): void {
  _state.onProgressPush = cb;
}

export function getIndexerCallbacks(): {
  getStats: () => {
    docCount: number;
    tagCount: number;
    linkCount: number;
    propertyCount: number;
    dbSizeKb: number;
    phase: "idle" | "indexing" | "ready";
    indexTotal: number;
    indexDone: number;
  } | null;
  rebuild: () => Promise<{ docCount: number; elapsedS: string }>;
} | null {
  if (!_state.database) return null;
  return {
    getStats: () => {
      const docCount = _state.database?.getDocumentCount() ?? 0;
      const tagCount = _state.database?.getAllTags().length ?? 0;
      const linkCount = _state.database?.getLinkCount() ?? 0;
      const propertyCount = _state.database?.getPropertyCount() ?? 0;
      const dbPath = _state.database?.getDbPath();
      let dbSizeKb = 0;
      try {
        if (dbPath) {
          const stat = fs.statSync(dbPath);
          dbSizeKb = Math.round(stat.size / 1024);
        }
      } catch {
        /* not saved yet */
      }
      return {
        docCount,
        tagCount,
        linkCount,
        propertyCount,
        dbSizeKb,
        phase: _state.progressState.phase,
        indexTotal: _state.progressState.indexTotal,
        indexDone: _state.progressState.indexDone,
      };
    },
    rebuild: async () => {
      if (!_state.database || !_state.currentWorkspacePath)
        throw new Error("Indexer is not initialized.");
      const wp = _state.currentWorkspacePath!;
      const start = Date.now();
      _state.progressState.phase = "idle";
      _state.progressState.indexDone = 0;
      _state.progressState.indexTotal = 0;
      await fullIndex(wp, { force: true });
      const elapsedS = ((Date.now() - start) / 1000).toFixed(1);
      const docCount = _state.database?.getDocumentCount() ?? 0;
      return { docCount, elapsedS };
    },
  };
}

export function getGraphCallbacks(): {
  getStats: () => {
    docCount: number;
    tagCount: number;
    dbSizeKb: number;
    phase: "idle" | "indexing" | "ready";
    indexTotal: number;
    indexDone: number;
  } | null;
  rebuild: () => Promise<{ docCount: number; elapsedS: string }>;
} {
  return {
    getStats: () => {
      const docCount = _state.database?.getDocumentCount() ?? 0;
      const tagCount = _state.database?.getAllTags().length ?? 0;
      const dbPath = _state.database?.getDbPath();
      let dbSizeKb = 0;
      try {
        if (dbPath) {
          const stat = fs.statSync(dbPath);
          dbSizeKb = Math.round(stat.size / 1024);
        }
      } catch {
        /* not saved yet */
      }
      return {
        docCount,
        tagCount,
        dbSizeKb,
        phase: _state.progressState.phase,
        indexTotal: _state.progressState.indexTotal,
        indexDone: _state.progressState.indexDone,
      };
    },
    rebuild: async () => {
      if (!_state.database || !_state.currentWorkspacePath)
        throw new Error("Knowledge Graph is not initialized.");
      const wp = _state.currentWorkspacePath!;
      const start = Date.now();
      _state.progressState.phase = "idle";
      _state.progressState.indexDone = 0;
      _state.progressState.indexTotal = 0;
      await fullIndex(wp, { force: true });
      const elapsedS = ((Date.now() - start) / 1000).toFixed(1);
      const docCount = _state.database?.getDocumentCount() ?? 0;
      return { docCount, elapsedS };
    },
  };
}
