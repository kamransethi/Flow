/**
 * Discriminated union of all events that flow through the extension event bus.
 *
 * Design principles:
 * - Every event carries enough context to act without querying external state.
 * - URIs are VS Code URIs (string form).
 * - Identifiers are the basename-without-extension (wikilink form).
 */

import type * as vscode from "vscode";

// ── Document lifecycle ────────────────────────────────────────────────────────

export interface DocumentRenamedEvent {
  readonly type: "document:renamed";
  readonly oldUri: vscode.Uri;
  readonly newUri: vscode.Uri;
  /** Wikilink identifier derived from old filename (no ext) */
  readonly oldIdentifier: string;
  /** Wikilink identifier derived from new filename (no ext) */
  readonly newIdentifier: string;
  readonly workspacePath: string;
}

export interface DocumentSavedEvent {
  readonly type: "document:saved";
  readonly uri: vscode.Uri;
  readonly content: string;
  readonly workspacePath: string;
}

export interface DocumentDeletedEvent {
  readonly type: "document:deleted";
  readonly uri: vscode.Uri;
  readonly identifier: string;
  readonly workspacePath: string;
}

export interface DocumentCreatedEvent {
  readonly type: "document:created";
  readonly uri: vscode.Uri;
  readonly identifier: string;
  readonly workspacePath: string;
}

// ── Wikilink changes ──────────────────────────────────────────────────────────

export interface WikilinkAddedEvent {
  readonly type: "wikilink:added";
  readonly sourceUri: vscode.Uri;
  readonly targetIdentifier: string;
}

export interface WikilinkRemovedEvent {
  readonly type: "wikilink:removed";
  readonly sourceUri: vscode.Uri;
  readonly targetIdentifier: string;
}

// ── Graph / index ─────────────────────────────────────────────────────────────

export interface GraphReindexedEvent {
  readonly type: "graph:reindexed";
  readonly workspacePath: string;
  readonly documentCount: number;
  readonly source:
    "wikilink" | "wikilink-resource" | "kg-full" | "kg-incremental" | "rename";
}

// ── Settings ──────────────────────────────────────────────────────────────────

export interface ConfigChangedEvent {
  readonly type: "config:changed";
  readonly keys: readonly string[];
}

// ── Webview ───────────────────────────────────────────────────────────────────

export interface WebviewOpenedEvent {
  readonly type: "webview:opened";
  readonly documentUri: vscode.Uri;
  readonly webviewId: string;
}

export interface WebviewClosedEvent {
  readonly type: "webview:closed";
  readonly documentUri: vscode.Uri;
  readonly webviewId: string;
}

// ── Flow lifecycle ───────────────────────────────────────────────────────

export interface FlowScopeChangedEvent {
  readonly type: "flow:scope-changed";
  readonly workspacePaths: string[];
  readonly reason: "initialize" | "workspace-folders-changed";
}

export interface FlowActiveDocumentChangedEvent {
  readonly type: "flow:active-document-changed";
  readonly uri: string | null;
}

/** The persisted graph for a workspace finished loading (spec 172). */
export interface FlowGraphReadyEvent {
  readonly type: "flow:graph-ready";
  readonly workspacePath: string;
}

// ── Union ─────────────────────────────────────────────────────────────────────

export type BusEvent =
  | DocumentRenamedEvent
  | DocumentSavedEvent
  | DocumentDeletedEvent
  | DocumentCreatedEvent
  | WikilinkAddedEvent
  | WikilinkRemovedEvent
  | GraphReindexedEvent
  | ConfigChangedEvent
  | WebviewOpenedEvent
  | WebviewClosedEvent
  | FlowScopeChangedEvent
  | FlowActiveDocumentChangedEvent
  | FlowGraphReadyEvent;

export type BusEventType = BusEvent["type"];

/** Extract the payload type for a specific event type string. */
export type BusEventOf<T extends BusEventType> = Extract<BusEvent, { type: T }>;
