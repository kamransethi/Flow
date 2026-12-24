/**
 * agentReviewSnapshots.ts — the last external change per document (spec 142,
 * ADR 0016): the content the editor showed before it and the content written.
 * In memory for the window's lifetime; never persisted. Closing the editor
 * keeps the entry, so "Revert agent change" works until the next external
 * write to the same file replaces it.
 *
 * The snapshot is served read-only to `vscode.diff` under the
 * `flow-agent-snapshot:` scheme (see features/agentReviewCommands.ts).
 */

import * as path from "path";
import * as vscode from "vscode";

export const AGENT_SNAPSHOT_SCHEME = "flow-agent-snapshot";

export interface AgentSnapshot {
  snapshot: string;
  /** The external content as applied; empty when unknown. */
  agentContent: string;
}

const snapshots = new Map<string, AgentSnapshot>();
const listeners = new Set<(docKey: string) => void>();

const keyOf = (docUri: vscode.Uri | string) =>
  typeof docUri === "string" ? docUri : docUri.toString();

export function setSnapshot(
  docUri: vscode.Uri | string,
  snapshot: string,
  agentContent = "",
): void {
  const key = keyOf(docUri);
  snapshots.set(key, { snapshot, agentContent });
  for (const listener of listeners) listener(key);
}

export function getSnapshot(
  docUri: vscode.Uri | string,
): AgentSnapshot | undefined {
  return snapshots.get(keyOf(docUri));
}

/** Notified with the document key whenever its snapshot is replaced. */
export function onDidChangeSnapshot(
  listener: (docKey: string) => void,
): vscode.Disposable {
  listeners.add(listener);
  return { dispose: () => listeners.delete(listener) };
}

/** Read-only URI of a document's snapshot; the query carries the document key. */
export function snapshotUri(docUri: vscode.Uri | string): vscode.Uri {
  const key = keyOf(docUri);
  const name = path.posix.basename(key.split("?")[0]);
  return vscode.Uri.parse(
    `${AGENT_SNAPSHOT_SCHEME}:/${encodeURIComponent(name)}?${encodeURIComponent(key)}`,
  );
}

/** The document key a snapshot URI points at. */
export function docKeyOfSnapshotUri(uri: vscode.Uri): string {
  return uri.query;
}

/** `vscode.diff` title: "<name> (before agent) <-> now". */
export function diffTitle(docUri: vscode.Uri): string {
  return `${path.posix.basename(docUri.path)} (before agent) <-> now`;
}

/** Forget every snapshot (tests: the store outlives any one document). */
export function clearSnapshots(): void {
  snapshots.clear();
}
