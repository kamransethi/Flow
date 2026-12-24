/**
 * Move correlation host for the Link Integrity Pipeline (spec 202 FR-001).
 *
 * FlowIndexService feeds watcher delete/create events here; this module owns
 * the per-workspace MoveCorrelator state, the correlation window timer, bulk
 * fallback and the decision dispatch (paired move -> pipeline, unpaired delete
 * -> prune, unpaired create -> index). Deletes are snapshotted before the prune
 * decision so a paired create can migrate the row instead.
 */

import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";
import type { GraphDatabase } from "../../../core/graph/database";
import { eventBus } from "../../../core/eventBus";
import { logError } from "../../../core/logger";
import { toErrorMessage } from "../../../shared/errorUtils";
import { notifyWikilinkChange } from "../flowState";
import {
  MoveCorrelator,
  DEFAULT_BURST_CAP,
  type CorrelatorDecision,
} from "./moveCorrelator";
import type { PipelineMoveInput } from "./linkIntegrityPipeline";

export const DEFAULT_CORRELATION_WINDOW_MS = 2000;

export interface PendingDeleteSnapshot {
  relPath: string;
  hash: string;
  headings: ReturnType<GraphDatabase["getStoredHeadings"]>;
}

export interface MoveCorrelationHostDeps {
  getDb: (workspacePath: string) => GraphDatabase | undefined;
  isKgActive: (workspacePath: string, db: GraphDatabase) => boolean;
  /** Index one markdown file now (creation/same-path re-create). */
  indexMarkdown: (
    workspacePath: string,
    db: GraphDatabase,
    fsPath: string,
  ) => Promise<void>;
  submitMoves: (moves: PipelineMoveInput[]) => Promise<void>;
  /** FR-005: report unpaired deletes (before they are pruned). */
  reportDeletes?: (
    workspacePath: string,
    db: GraphDatabase,
    relPaths: string[],
  ) => void;
}

interface CorrelatorState {
  correlator: MoveCorrelator;
  deletes: Map<string, PendingDeleteSnapshot>;
  creates: Map<string, { relPath: string }>;
  deleteWaiters: Map<string, Array<() => void>>;
  createWaiters: Map<string, Array<() => void>>;
  timer: ReturnType<typeof setTimeout> | null;
  bulk: boolean;
  bulkTimer: ReturnType<typeof setTimeout> | null;
  lastEventAt: number;
}

interface HostOptions {
  correlationWindowMs: number;
  burstCap: number;
  now: () => number;
}

function isSameOrUnderRel(relPath: string, prefix: string): boolean {
  const r = relPath.toLowerCase();
  const p = prefix.toLowerCase();
  return r === p || r.startsWith(`${p}/`);
}

function toAbsPath(workspacePath: string, relPath: string): string {
  return path.resolve(workspacePath, ...relPath.split("/"));
}

function readContentHash(fsPath: string): string | null {
  try {
    const content = fs.readFileSync(fsPath, "utf8");
    return crypto.createHash("sha256").update(content).digest("hex");
  } catch {
    return null;
  }
}

function addWaiter(
  map: Map<string, Array<() => void>>,
  key: string,
): Promise<void> {
  return new Promise<void>((resolve) => {
    const list = map.get(key) ?? [];
    list.push(resolve);
    map.set(key, list);
  });
}

function takeWaiters(
  map: Map<string, Array<() => void>>,
  key: string,
): Array<() => void> {
  const list = map.get(key);
  if (!list) return [];
  map.delete(key);
  return list;
}

function isMarkdownRelPath(relPath: string): boolean {
  const ext = path.extname(relPath).toLowerCase();
  return ext === ".md" || ext === ".markdown";
}

function isDirectoryOnDisk(fsPath: string): boolean {
  try {
    return fs.statSync(fsPath).isDirectory();
  } catch {
    return false;
  }
}

interface FolderPair {
  oldKey: string;
  newKey: string;
}

function matchFolderPairs(
  state: CorrelatorState,
  oldPrefix: string,
  newPrefix: string,
): FolderPair[] {
  const oldRoot = oldPrefix.replace(/\/+$/, "");
  const newRoot = newPrefix.replace(/\/+$/, "");
  const createsByLower = new Map(
    [...state.creates.keys()].map((key) => [key.toLowerCase(), key]),
  );
  const pairs: FolderPair[] = [];
  for (const oldKey of state.deletes.keys()) {
    if (!isSameOrUnderRel(oldKey, oldRoot)) continue;
    const suffix = oldKey.slice(oldRoot.length).replace(/^\/+/, "");
    if (!suffix) continue;
    const actualNew = createsByLower.get(`${newRoot}/${suffix}`.toLowerCase());
    if (!actualNew) continue;
    pairs.push({ oldKey, newKey: actualNew });
  }
  return pairs;
}

function drainAllWaiters(
  map: Map<string, Array<() => void>>,
): Array<() => void> {
  const drained: Array<() => void> = [];
  for (const key of [...map.keys()]) {
    drained.push(...takeWaiters(map, key));
  }
  return drained;
}

function resolveAllWaiters(map: Map<string, Array<() => void>>): void {
  for (const resolve of drainAllWaiters(map)) resolve();
}

/** Prune one deleted path from the graph and notify listeners. */
export function pruneDeletedDocument(
  workspacePath: string,
  db: GraphDatabase,
  relPath: string,
  kgActive: boolean,
): void {
  db.deleteDocument(relPath);
  db.resolveLinks();
  db.scheduleSave();
  notifyWikilinkChange();
  eventBus.emit({
    type: "graph:reindexed",
    workspacePath,
    documentCount: 0,
    source: kgActive ? "kg-incremental" : "wikilink",
  });
}

export class MoveCorrelationHost {
  private readonly states = new Map<string, CorrelatorState>();
  private readonly windowMs: number;
  private readonly burstCap: number;
  private readonly now: () => number;

  constructor(
    private readonly deps: MoveCorrelationHostDeps,
    options: Partial<HostOptions> = {},
  ) {
    this.windowMs =
      options.correlationWindowMs ?? DEFAULT_CORRELATION_WINDOW_MS;
    this.burstCap = options.burstCap ?? DEFAULT_BURST_CAP;
    this.now = options.now ?? (() => Date.now());
  }

  /**
   * Snapshot a deleted indexed markdown document and defer the prune until
   * the correlation window closes. Resolves once the path is decided (pruned
   * or migrated as a move).
   */
  async handleDeleted(
    workspacePath: string,
    relPath: string,
    hash: string,
    headings: PendingDeleteSnapshot["headings"],
  ): Promise<void> {
    const state = this.getState(workspacePath);
    if (state.bulk) {
      this.scheduleBulkEnd(workspacePath, state);
      const db = this.deps.getDb(workspacePath);
      if (db) {
        pruneDeletedDocument(
          workspacePath,
          db,
          relPath,
          this.deps.isKgActive(workspacePath, db),
        );
      }
      return;
    }
    if (state.deletes.has(relPath)) {
      await addWaiter(state.deleteWaiters, relPath);
      return;
    }
    state.deletes.set(relPath, { relPath, hash, headings });
    state.lastEventAt = this.now();
    const decisions = state.correlator.record({
      kind: "deleted",
      path: relPath,
      hash,
    });
    if (decisions.some((d) => d.kind === "bulk")) {
      await this.handleBulk(workspacePath, state);
      return;
    }
    this.scheduleFlush(workspacePath, state);
    await addWaiter(state.deleteWaiters, relPath);
  }

  /**
   * A markdown create/change arrived. Existing indexed docs index at once;
   * new paths become `created` correlation events and index once the window
   * closes (or after a paired move migrates them).
   */
  async handleMarkdownCandidate(
    workspacePath: string,
    db: GraphDatabase,
    uri: { fsPath: string },
    relPath: string,
  ): Promise<{ deferred: Promise<void> | null }> {
    const state = this.getState(workspacePath);
    if (state.bulk) {
      this.scheduleBulkEnd(workspacePath, state);
      await this.deps.indexMarkdown(workspacePath, db, uri.fsPath);
      return { deferred: null };
    }
    if (state.creates.has(relPath)) {
      return { deferred: this.createDeferral(state, relPath) };
    }
    const existingDoc = db.getDocumentByPath(relPath);
    if (existingDoc && !state.deletes.has(relPath)) {
      await this.deps.indexMarkdown(workspacePath, db, uri.fsPath);
      return { deferred: null };
    }
    const hash = readContentHash(uri.fsPath);
    if (!hash) {
      await this.deps.indexMarkdown(workspacePath, db, uri.fsPath);
      return { deferred: null };
    }
    state.creates.set(relPath, { relPath });
    state.lastEventAt = this.now();
    const decisions = state.correlator.record({
      kind: "created",
      path: relPath,
      hash,
    });
    if (decisions.some((d) => d.kind === "bulk")) {
      await this.handleBulk(workspacePath, state);
      return { deferred: null };
    }
    this.scheduleFlush(workspacePath, state);
    return { deferred: this.createDeferral(state, relPath) };
  }

  /** Forget timers/waiters for a workspace folder (removed or disposed). */
  clear(workspacePath: string): void {
    const state = this.states.get(workspacePath);
    if (!state) return;
    if (state.timer) clearTimeout(state.timer);
    if (state.bulkTimer) clearTimeout(state.bulkTimer);
    resolveAllWaiters(state.deleteWaiters);
    resolveAllWaiters(state.createWaiters);
    this.states.delete(workspacePath);
  }

  dispose(): void {
    for (const workspacePath of [...this.states.keys()]) {
      this.clear(workspacePath);
    }
  }

  private getState(workspacePath: string): CorrelatorState {
    let state = this.states.get(workspacePath);
    if (!state) {
      state = {
        correlator: this.createCorrelator(),
        deletes: new Map(),
        creates: new Map(),
        deleteWaiters: new Map(),
        createWaiters: new Map(),
        timer: null,
        bulk: false,
        bulkTimer: null,
        lastEventAt: 0,
      };
      this.states.set(workspacePath, state);
    }
    return state;
  }

  private createCorrelator(): MoveCorrelator {
    return new MoveCorrelator({
      windowMs: this.windowMs,
      burstCap: this.burstCap,
      now: this.now,
    });
  }

  private createDeferral(
    state: CorrelatorState,
    relPath: string,
  ): Promise<void> {
    return new Promise<void>((resolve) => {
      const waiters = state.createWaiters.get(relPath) ?? [];
      waiters.push(resolve);
      state.createWaiters.set(relPath, waiters);
    });
  }

  private scheduleFlush(workspacePath: string, state: CorrelatorState): void {
    if (state.timer) clearTimeout(state.timer);
    state.timer = setTimeout(() => {
      state.timer = null;
      const at = Math.max(this.now(), state.lastEventAt + this.windowMs);
      void this.flush(workspacePath, at);
    }, this.windowMs);
  }

  private scheduleBulkEnd(workspacePath: string, state: CorrelatorState): void {
    if (state.bulkTimer) clearTimeout(state.bulkTimer);
    state.bulkTimer = setTimeout(() => {
      const current = this.states.get(workspacePath);
      if (!current) return;
      current.bulk = false;
      current.bulkTimer = null;
    }, this.windowMs);
  }

  private async handleBulk(
    workspacePath: string,
    state: CorrelatorState,
  ): Promise<void> {
    if (state.timer) {
      clearTimeout(state.timer);
      state.timer = null;
    }
    // Detach the pending batch synchronously so events arriving during the
    // async indexing below go straight through normal bulk handling.
    const deletes = [...state.deletes.values()];
    const creates = [...state.creates.keys()];
    state.deletes.clear();
    state.creates.clear();
    const deleteResolvers = drainAllWaiters(state.deleteWaiters);
    const createResolvers = drainAllWaiters(state.createWaiters);
    state.correlator = this.createCorrelator();
    state.bulk = true;
    this.scheduleBulkEnd(workspacePath, state);

    const db = this.deps.getDb(workspacePath);
    if (db) {
      const kgActive = this.deps.isKgActive(workspacePath, db);
      let mutated = false;
      let indexed = false;
      for (const snapshot of deletes) {
        db.deleteDocument(snapshot.relPath);
        mutated = true;
      }
      for (const relPath of creates) {
        const abs = toAbsPath(workspacePath, relPath);
        if (!fs.existsSync(abs)) continue;
        await this.deps.indexMarkdown(workspacePath, db, abs);
        indexed = true;
      }
      if (mutated || indexed) {
        db.resolveLinks();
        db.scheduleSave();
        notifyWikilinkChange();
        eventBus.emit({
          type: "graph:reindexed",
          workspacePath,
          documentCount: 0,
          source: kgActive ? "kg-incremental" : "wikilink",
        });
      }
    }
    for (const resolve of deleteResolvers) resolve();
    for (const resolve of createResolvers) resolve();
  }

  private async flush(workspacePath: string, at: number): Promise<void> {
    const state = this.states.get(workspacePath);
    if (!state || state.bulk) return;
    const db = this.deps.getDb(workspacePath);
    if (!db) {
      state.deletes.clear();
      state.creates.clear();
      resolveAllWaiters(state.deleteWaiters);
      resolveAllWaiters(state.createWaiters);
      return;
    }
    const decisions: CorrelatorDecision[] = state.correlator.flush(at);
    if (decisions.length === 0) {
      if (state.deletes.size > 0 || state.creates.size > 0) {
        this.scheduleFlush(workspacePath, state);
      }
      return;
    }

    const kgActive = this.deps.isKgActive(workspacePath, db);
    const unpairedDeletes = decisions
      .filter(
        (
          decision,
        ): decision is Extract<CorrelatorDecision, { kind: "delete" }> =>
          decision.kind === "delete",
      )
      .map((decision) => decision.path);
    if (unpairedDeletes.length > 0) {
      try {
        this.deps.reportDeletes?.(workspacePath, db, unpairedDeletes);
      } catch (err) {
        logError(
          "[LinkIntegrity]",
          `Delete impact report failed: ${toErrorMessage(err)}`,
          { toast: false },
        );
      }
    }
    const moves: PipelineMoveInput[] = [];
    const deleteResolvers: Array<() => void> = [];
    const createResolvers: Array<() => void> = [];
    let mutated = false;
    let indexed = false;

    for (const decision of decisions) {
      if (decision.kind === "move") {
        const oldKey = decision.oldPath;
        const newKey = decision.newPath;
        if (decision.isDirectory) {
          const pairs = matchFolderPairs(state, oldKey, newKey);
          const oldFolderGone = !isDirectoryOnDisk(
            toAbsPath(workspacePath, oldKey),
          );
          const matchedOld = new Set(pairs.map((p) => p.oldKey.toLowerCase()));
          const remainingOldDocs = db
            .getAllDocuments()
            .filter(
              (doc) =>
                isMarkdownRelPath(doc.path) &&
                isSameOrUnderRel(doc.path, oldKey) &&
                !matchedOld.has(doc.path.toLowerCase()),
            );
          const validFolder =
            pairs.length > 0 && oldFolderGone && remainingOldDocs.length === 0;
          for (const pair of pairs) {
            state.deletes.delete(pair.oldKey);
            state.creates.delete(pair.newKey);
            deleteResolvers.push(
              ...takeWaiters(state.deleteWaiters, pair.oldKey),
            );
            createResolvers.push(
              ...takeWaiters(state.createWaiters, pair.newKey),
            );
          }
          if (validFolder) {
            moves.push({
              workspacePath,
              oldFsPath: toAbsPath(workspacePath, oldKey),
              newFsPath: toAbsPath(workspacePath, newKey),
              isDirectory: true,
              source: "correlator",
            });
          } else {
            // Partial/folder-remaining moves must stay individual file moves
            // so untouched siblings keep their links and graph rows.
            for (const pair of pairs) {
              moves.push({
                workspacePath,
                oldFsPath: toAbsPath(workspacePath, pair.oldKey),
                newFsPath: toAbsPath(workspacePath, pair.newKey),
                source: "correlator",
              });
            }
          }
        } else {
          const oldExisted = state.deletes.delete(oldKey);
          const newExisted = state.creates.delete(newKey);
          if (oldExisted) {
            deleteResolvers.push(...takeWaiters(state.deleteWaiters, oldKey));
          }
          if (newExisted) {
            createResolvers.push(...takeWaiters(state.createWaiters, newKey));
          }
          if (oldKey === newKey) {
            // Deleted and recreated in place: re-index, never prune.
            await this.deps.indexMarkdown(
              workspacePath,
              db,
              toAbsPath(workspacePath, newKey),
            );
            indexed = true;
          } else {
            moves.push({
              workspacePath,
              oldFsPath: toAbsPath(workspacePath, oldKey),
              newFsPath: toAbsPath(workspacePath, newKey),
              source: "correlator",
            });
          }
        }
      } else if (decision.kind === "delete") {
        state.deletes.delete(decision.path);
        deleteResolvers.push(
          ...takeWaiters(state.deleteWaiters, decision.path),
        );
        db.deleteDocument(decision.path);
        mutated = true;
      } else if (decision.kind === "create") {
        state.creates.delete(decision.path);
        createResolvers.push(
          ...takeWaiters(state.createWaiters, decision.path),
        );
        await this.deps.indexMarkdown(
          workspacePath,
          db,
          toAbsPath(workspacePath, decision.path),
        );
        indexed = true;
      } else if (decision.kind === "bulk") {
        await this.handleBulk(workspacePath, state);
        return;
      }
    }

    if (mutated || indexed) {
      db.resolveLinks();
      db.scheduleSave();
      notifyWikilinkChange();
      eventBus.emit({
        type: "graph:reindexed",
        workspacePath,
        documentCount: 0,
        source: kgActive ? "kg-incremental" : "wikilink",
      });
    }

    try {
      if (moves.length > 0) await this.deps.submitMoves(moves);
    } finally {
      for (const resolve of deleteResolvers) resolve();
      for (const resolve of createResolvers) resolve();
    }
    if (state.deletes.size > 0 || state.creates.size > 0) {
      this.scheduleFlush(workspacePath, state);
    }
  }
}
