/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * flowState — shared runtime state for the Flow knowledge-graph feature.
 *
 * All other flow service modules import from here; this file must never import
 * from any other flow service module (flowIndexer, flowInit, etc.) to avoid
 * circular dependencies.
 */

import * as vscode from "vscode";
import type { GraphDatabase } from "../../core/graph/database";
import { eventBus } from "../../core/eventBus";
import { logWarn } from "../../core/logger";

// ── Interfaces ────────────────────────────────────────────────────────────────

/** Shape of the progress state snapshot returned by getProgressState(). */
export interface ProgressState {
  phase: "idle" | "indexing" | "ready";
  indexTotal: number;
  indexDone: number;
}

export interface WikilinkDocument {
  identifier: string; // filename stem (e.g. "notes" for "notes.md")
  title: string;
  fsPath: string; // absolute path
  workspacePath: string;
  aliases?: string[];
  blocks?: string[];
  sections: Array<{ label: string; level: number }>;
}

export interface WikilinkBacklinkSummary {
  sourcePath: string;
  sourceTitle: string;
}

// ── Module-level singletons ───────────────────────────────────────────────────

/** Shared mutable state object for the KG feature. */
export const _state = {
  database: null as GraphDatabase | null,
  currentWorkspacePath: null as string | null,
  disposables: [] as vscode.Disposable[],
  progressState: {
    phase: "idle" as "idle" | "indexing" | "ready",
    indexTotal: 0,
    indexDone: 0,
  },
  onError: null as ((errorMessage: string) => void) | null,
  onProgressPush: null as (() => void) | null,
};

/** Wikilink multi-root index (always-on, independent of KG flag). */
export const wikilinkDatabases = new Map<string, GraphDatabase>();

/** Event emitter fired whenever the wikilink index changes. */
export const wikilinkChangeEmitter = new vscode.EventEmitter<void>();

/** Fire the wikilink-change event. Call this whenever the index is mutated. */
export function notifyWikilinkChange(): void {
  wikilinkChangeEmitter.fire();
}

// ── Single graph load per workspace (spec 172 A1) ────────────────────────────

/** One in-flight or finished graph load per workspace path. */
const graphLoads = new Map<string, Promise<GraphDatabase>>();
const readyWaiters = new Map<
  string,
  { promise: Promise<void>; resolve: () => void }
>();

function readyWaiter(workspacePath: string): {
  promise: Promise<void>;
  resolve: () => void;
} {
  let waiter = readyWaiters.get(workspacePath);
  if (!waiter) {
    let resolve: () => void = () => undefined;
    const promise = new Promise<void>((r) => {
      resolve = r;
    });
    waiter = { promise, resolve };
    readyWaiters.set(workspacePath, waiter);
  }
  return waiter;
}

/**
 * The graph for `workspacePath`, opened once: the first caller's `open`
 * runs and every later caller shares its promise. The promise is stored
 * before `open` awaits anything, so concurrent callers never load twice.
 * A failed load is forgotten so a later call can retry.
 */
export function getOrOpenGraph(
  workspacePath: string,
  open: () => Promise<GraphDatabase>,
): Promise<GraphDatabase> {
  const existing = graphLoads.get(workspacePath);
  if (existing) return existing;
  const load = open().then(
    (db) => {
      readyWaiter(workspacePath).resolve();
      eventBus.emit({ type: "flow:graph-ready", workspacePath });
      return db;
    },
    (err: unknown) => {
      graphLoads.delete(workspacePath);
      throw err;
    },
  );
  graphLoads.set(workspacePath, load);
  return load;
}

/** True when a graph load for `workspacePath` has started (or finished). */
export function hasGraphLoad(workspacePath: string): boolean {
  return graphLoads.has(workspacePath);
}

/**
 * Resolves once the graph for `workspacePath` is loaded. Safe to call before
 * any load has started: it waits for the first successful one.
 */
export function graphReady(workspacePath: string): Promise<void> {
  return readyWaiter(workspacePath).promise;
}

/**
 * Waits up to `ms` for the graph of `workspacePath`; true once it is ready,
 * false on timeout. Never rejects. After the ready signal it yields one
 * macrotask so the loader's continuation has registered the database in
 * `wikilinkDatabases` before the caller reads it.
 */
export async function awaitGraph(
  workspacePath: string,
  ms: number,
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), ms);
  });
  const ready = await Promise.race([
    graphReady(workspacePath).then(() => true as const),
    timedOut,
  ]);
  clearTimeout(timer);
  if (ready) await new Promise<void>((resolve) => setImmediate(resolve));
  return ready;
}

/**
 * The workspace's database, waiting up to `ms` for the graph to load when it
 * isn't open yet (spec 172). Undefined on timeout.
 */
export async function getDbWhenReady(
  workspacePath: string,
  getDb: (workspacePath: string) => GraphDatabase | undefined,
  ms: number,
): Promise<GraphDatabase | undefined> {
  const db = getDb(workspacePath);
  if (db) return db;
  if (await awaitGraph(workspacePath, ms)) return getDb(workspacePath);
  logWarn(
    "flow",
    `Graph for ${workspacePath} not ready after ${ms} ms; skipping`,
  );
  return undefined;
}

/** How long the Link Guardian waits for the graph before skipping. */
export const GUARD_GRAPH_WAIT_MS = 30_000;

/** Forget a workspace's graph load (folder removed, deactivate). */
export function forgetGraphLoad(workspacePath?: string): void {
  if (workspacePath === undefined) {
    graphLoads.clear();
    readyWaiters.clear();
    return;
  }
  graphLoads.delete(workspacePath);
  readyWaiters.delete(workspacePath);
}
