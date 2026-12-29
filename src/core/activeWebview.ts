/**
 * Author: Flux Software
 *
 * Licensed under the GNU Affero General Public License v3.0 (AGPL-3.0). See LICENSE file in the project root for details.
 */

import * as vscode from "vscode";

let activeWebviewPanel: vscode.WebviewPanel | undefined;

/** URI of the document currently open in the active custom editor. */
let activeDocumentUri: vscode.Uri | undefined;
const activeDocumentEmitter = new vscode.EventEmitter<vscode.Uri | undefined>();

/**
 * Fires every time the custom editor's webview becomes the active panel,
 * regardless of whether the document URI actually changed — unlike
 * onDidActiveDocumentChange, which only fires on a real URI change.
 * Lets listeners (e.g. the knowledge graph panel) distinguish "the editor
 * was refocused" from "the editor now shows a different document", since
 * refocusing the same document is otherwise a silent no-op.
 */
const editorFocusedEmitter = new vscode.EventEmitter<vscode.Uri | undefined>();

/** Currently selected text in the WYSIWYG editor (empty string = no selection). */
let currentSelectedText = "";

/** Selection range (ProseMirror positions) for the active editor. */
let currentSelectionRange: { from: number; to: number } | undefined;

function setActiveContext(isActive: boolean) {
  vscode.commands.executeCommand("setContext", "flow.isActive", isActive);
  if (!isActive) {
    // Clear selection when editor loses focus
    setSelectedText("");
  }
}

export function setActiveWebviewPanel(panel: vscode.WebviewPanel | undefined) {
  activeWebviewPanel = panel;
  setActiveContext(!!panel);
  if (!panel) {
    setActiveDocumentUri(undefined);
    currentSelectionRange = undefined;
  }
}

export function getActiveWebviewPanel(): vscode.WebviewPanel | undefined {
  return activeWebviewPanel;
}

/** Update the stored selection text and the hasSelection context key. */
export function setSelectedText(text: string) {
  currentSelectedText = text;
  vscode.commands.executeCommand(
    "setContext",
    "flow.hasSelection",
    text.length > 0,
  );
}

/** Retrieve the current selected text (empty string when nothing is selected). */
export function getSelectedText(): string {
  return currentSelectedText;
}

/** Set the active document URI (called when custom editor resolves a document). */
export function setActiveDocumentUri(uri: vscode.Uri | undefined) {
  if (activeDocumentUri?.toString() === uri?.toString()) {
    return;
  }
  activeDocumentUri = uri;
  activeDocumentEmitter.fire(uri);
}

/** Get the URI of the document in the active custom editor. */
export function getActiveDocumentUri(): vscode.Uri | undefined {
  return activeDocumentUri;
}

/** Subscribe to active custom-editor document changes. */
export function onDidActiveDocumentChange(
  listener: (uri: vscode.Uri | undefined) => void,
): vscode.Disposable {
  return activeDocumentEmitter.event(listener);
}

/**
 * Notify listeners that the custom editor's webview just became the active
 * panel (called from the same onDidChangeViewState branch that calls
 * setActiveDocumentUri). Always fires — does not de-dupe against the
 * current document, since "refocused the same document" is exactly the
 * case setActiveDocumentUri's de-dupe would otherwise swallow.
 */
export function fireEditorFocused(uri: vscode.Uri | undefined) {
  editorFocusedEmitter.fire(uri);
}

/** Subscribe to the editor webview regaining focus (see fireEditorFocused). */
export function onEditorFocused(
  listener: (uri: vscode.Uri | undefined) => void,
): vscode.Disposable {
  return editorFocusedEmitter.event(listener);
}

// ── Cross-file anchor scrolling ───────────────────────────────────────────────
//
// Following a `file.md#anchor` link opens the target in its own webview. To
// scroll that webview to the heading we must deliver a SCROLL_TO_ANCHOR message
// once its editor is ready. A freshly-opened document emits READY (deferred
// delivery); an already-open document does not (immediate delivery to its live
// webview). Both cases are keyed by `document.uri.toString()` — safe because the
// custom editor is registered with `supportsMultipleEditorsPerDocument: false`.

/** A live editor webview that has completed its READY handshake. */
export interface ReadyWebview {
  uri: vscode.Uri;
  webview: vscode.Webview;
}

/** Live webviews that have completed their READY handshake, keyed by doc URI. */
const readyWebviews = new Map<string, ReadyWebview>();
const webviewReadyEmitter = new vscode.EventEmitter<ReadyWebview>();

/** Anchor slug awaiting a fresh webview's READY handshake, keyed by doc URI. */
const pendingScrollAnchors = new Map<string, string>();

export interface PendingOpenProperties {
  tab: "outline" | "properties" | "links" | "issues" | "ai";
  showWorkingDiff?: boolean;
}

/** Properties request awaiting a fresh webview's READY handshake. */
const pendingOpenProperties = new Map<string, PendingOpenProperties>();

/** Record a webview as ready (editor initialised) for its document. */
export function markWebviewReady(
  uri: vscode.Uri,
  webview: vscode.Webview,
): void {
  const entry = { uri, webview };
  readyWebviews.set(uri.toString(), entry);
  webviewReadyEmitter.fire(entry);
}

/** The live, ready webview for a document, or undefined if none has booted. */
export function getReadyWebview(uri: vscode.Uri): vscode.Webview | undefined {
  return readyWebviews.get(uri.toString())?.webview;
}

/** Every live, ready editor webview with its document URI. */
export function listReadyWebviews(): ReadyWebview[] {
  return [...readyWebviews.values()];
}

/** Fires each time an editor webview completes its READY handshake (also on reload). */
export function onDidWebviewReady(
  listener: (entry: ReadyWebview) => void,
): vscode.Disposable {
  return webviewReadyEmitter.event(listener);
}

/** Forget a document's webview and any pending anchor (call on dispose). */
export function clearWebviewReady(uri: vscode.Uri): void {
  const key = uri.toString();
  readyWebviews.delete(key);
  pendingScrollAnchors.delete(key);
  pendingOpenProperties.delete(key);
}

export function setPendingOpenProperties(
  uri: vscode.Uri,
  request: PendingOpenProperties,
): void {
  pendingOpenProperties.set(uri.toString(), request);
}

export function takePendingOpenProperties(
  uri: vscode.Uri,
): PendingOpenProperties | undefined {
  const key = uri.toString();
  const request = pendingOpenProperties.get(key);
  if (request) pendingOpenProperties.delete(key);
  return request;
}

/** Queue an anchor slug to scroll to when the document's webview becomes ready. */
export function setPendingScrollAnchor(uri: vscode.Uri, slug: string): void {
  pendingScrollAnchors.set(uri.toString(), slug);
}

/** Retrieve and remove the pending anchor slug for a document (one-shot). */
export function takePendingScrollAnchor(uri: vscode.Uri): string | undefined {
  const key = uri.toString();
  const slug = pendingScrollAnchors.get(key);
  if (slug !== undefined) pendingScrollAnchors.delete(key);
  return slug;
}

/** Update the selection range (ProseMirror positions). */
export function setSelectionRange(
  range: { from: number; to: number } | undefined,
) {
  currentSelectionRange = range;
}

/** Get the current selection range. */
export function getSelectionRange(): { from: number; to: number } | undefined {
  return currentSelectionRange;
}
