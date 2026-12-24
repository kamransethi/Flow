/**
 * Tests for the editor-focus signaling added to core/activeWebview.ts.
 */
import * as vscode from "vscode";
import {
  fireEditorFocused,
  onEditorFocused,
  setActiveDocumentUri,
  onDidActiveDocumentChange,
} from "../../core/activeWebview";

describe("onEditorFocused / fireEditorFocused", () => {
  it("notifies subscribers when the editor is focused", () => {
    const listener = jest.fn();
    const sub = onEditorFocused(listener);
    const uri = vscode.Uri.file("/vault/a.md");

    fireEditorFocused(uri);

    expect(listener).toHaveBeenCalledWith(uri);
    sub.dispose();
  });

  it("fires even when the URI is the same as the last known active document", () => {
    const uri = vscode.Uri.file("/vault/a.md");
    setActiveDocumentUri(uri);

    const editorFocusListener = jest.fn();
    const activeDocListener = jest.fn();
    const editorFocusSub = onEditorFocused(editorFocusListener);
    const activeDocSub = onDidActiveDocumentChange(activeDocListener);

    // Refocusing the same document: setActiveDocumentUri would no-op (see
    // its own de-dupe), but fireEditorFocused must still notify listeners —
    // this is exactly the "refocused the same doc" case that needs signaling.
    setActiveDocumentUri(uri);
    fireEditorFocused(uri);

    expect(activeDocListener).not.toHaveBeenCalled();
    expect(editorFocusListener).toHaveBeenCalledWith(uri);

    editorFocusSub.dispose();
    activeDocSub.dispose();
  });

  it("stops notifying a listener after it disposes its subscription", () => {
    const listener = jest.fn();
    const sub = onEditorFocused(listener);
    sub.dispose();

    fireEditorFocused(vscode.Uri.file("/vault/b.md"));

    expect(listener).not.toHaveBeenCalled();
  });
});
