/**
 * Registry of Markdown documents currently hosted by the Flow webview editor.
 *
 * The Link Integrity Pipeline uses this seam to deliver an in-memory fix to a
 * Flow-editor buffer through the existing DocumentSync queue + UPDATE document
 * message, so no new webview message type is needed (spec 202 FR-003).
 */

import * as path from "path";
import type * as vscode from "vscode";

export interface FlowDocumentHost {
  document: vscode.TextDocument;
  /**
   * Serialize the fix into the document buffer (left dirty) and refresh the
   * webview. `expectedCurrentText`, when given, must still equal the buffer
   * text after any queue wait or the edit is skipped.
   */
  deliverBufferEdit: (
    newContent: string,
    expectedCurrentText?: string,
  ) => Promise<boolean>;
}

const hosts = new Map<string, Set<FlowDocumentHost>>();

function pathKey(fsPath: string): string {
  if (!fsPath) return "";
  const resolved = path.resolve(fsPath);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function hostPathKey(host: FlowDocumentHost): string {
  const fsPath = host.document.uri.fsPath;
  if (fsPath) return pathKey(fsPath);
  return host.document.uri.toString?.() ?? "";
}

export function registerFlowDocumentHost(
  host: FlowDocumentHost,
): vscode.Disposable {
  const key = hostPathKey(host);
  let set = hosts.get(key);
  if (!set) {
    set = new Set();
    hosts.set(key, set);
  }
  set.add(host);
  return {
    dispose: () => {
      const current = hosts.get(key);
      if (!current) return;
      current.delete(host);
      if (current.size === 0) hosts.delete(key);
    },
  };
}

export function getFlowDocumentHostsForPath(
  fsPath: string,
): FlowDocumentHost[] {
  return [...(hosts.get(pathKey(fsPath)) ?? [])];
}

/** Test-only: drop every registered host. */
export function clearFlowDocumentHostsForTests(): void {
  hosts.clear();
}
