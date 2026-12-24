/**
 * Shared state and types for the Settings panel's message handlers
 * (src/editor/handlers/settings/*SettingsHandler.ts).
 *
 * Kept outside SettingsPanel.ts so the handler modules, which SettingsPanel
 * composes, don't import it back (an import cycle).
 */

import type { SemanticIndexStatus } from "../shared/semanticModel";
import type * as vscode from "vscode";

/** One Settings-panel message handler. */
export type SettingsMessageHandler = (
  msg: { type: string; [key: string]: unknown },
  panel: vscode.WebviewPanel,
  context?: vscode.ExtensionContext,
) => Promise<void> | void;

/** Settings-panel handlers keyed by message type. */
export type SettingsMessageHandlers = Record<string, SettingsMessageHandler>;

export interface IndexerCallbacks {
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
}

export interface GraphCallbacks {
  getStats: () => {
    docCount: number;
    tagCount: number;
    dbSizeKb: number;
    phase: "idle" | "indexing" | "ready";
    indexTotal: number;
    indexDone: number;
  } | null;
  rebuild: () => Promise<{ docCount: number; elapsedS: string }>;
}

let indexerCallbacks: IndexerCallbacks | undefined;
let graphCallbacks: GraphCallbacks | undefined;

/**
 * Set the indexer/graph callbacks the Indexer and Knowledge Graph settings
 * pages use. Both the standalone settings panel and the in-editor overlay
 * (settingsBridgeHandler) call this, so the pages have live stats/rebuild
 * access regardless of which surface opened Settings.
 */
export function setSettingsPanelCallbacks(callbacks?: {
  indexer?: IndexerCallbacks;
  graph?: GraphCallbacks;
}): void {
  if (callbacks?.indexer) indexerCallbacks = callbacks.indexer;
  if (callbacks?.graph) graphCallbacks = callbacks.graph;
}

export function getIndexerCallbacks(): IndexerCallbacks | undefined {
  return indexerCallbacks;
}

export function getGraphCallbacks(): GraphCallbacks | undefined {
  return graphCallbacks;
}

/**
 * What the Settings page needs from the semantic index (spec 165). The
 * activator (src/features/activation/semantic.ts) sets it, so src/editor/
 * never imports src/features/.
 */
export interface SemanticIndexAccess {
  getStatus(): SemanticIndexStatus;
  onDidChange(listener: (status: SemanticIndexStatus) => void): () => void;
  rebuild(): Promise<void>;
  deleteIndex(): Promise<void>;
  openFolder(): Promise<void>;
}

let semanticIndexAccess: SemanticIndexAccess | undefined;

export function setSemanticIndexAccess(
  access: SemanticIndexAccess | undefined,
): void {
  semanticIndexAccess = access;
}

export function getSemanticIndexAccess(): SemanticIndexAccess | undefined {
  return semanticIndexAccess;
}
