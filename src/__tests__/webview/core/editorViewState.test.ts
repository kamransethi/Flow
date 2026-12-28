/** @jest-environment jsdom */
import type { Editor } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { buildPanelsTestEditor } from "../../extensions/panels/testEditorHelper";
import { setMarkdownContentWithoutHistory } from "../../../webview/core/editorExtensions";
import {
  createEditorHistoryTracker,
  restoreEditorSelection,
  restorePersistedHistory,
  type EditorHistoryTracker,
} from "../../../webview/core/editorViewState";

const editors: Editor[] = [];
const trackers: EditorHistoryTracker[] = [];

afterEach(() => {
  for (const tracker of trackers.splice(0)) tracker.dispose();
  for (const editor of editors.splice(0)) editor.destroy();
});

function mount(markdown: string): Editor {
  const element = document.createElement("div");
  document.body.appendChild(element);
  const editor = buildPanelsTestEditor([], { element });
  editors.push(editor);
  setMarkdownContentWithoutHistory(editor, markdown);
  return editor;
}

function appendEdit(editor: Editor, text: string): void {
  const pos = editor.state.doc.content.size - 1;
  const tr = editor.state.tr.insertText(text, pos);
  closeHistory(tr);
  editor.view.dispatch(tr);
}

function track(
  editor: Editor,
  initial?: ReturnType<EditorHistoryTracker["getHistory"]>,
) {
  const tracker = createEditorHistoryTracker(editor, initial, () => {});
  trackers.push(tracker);
  return tracker;
}

function text(editor: Editor): string {
  return editor.state.doc.textContent;
}

describe("editor view state: undo/redo persistence (spec 235 P0)", () => {
  it("records undo snapshots and restores undo + redo across a fresh editor", () => {
    const original = mount("base");
    const tracker = track(original);
    appendEdit(original, " one");
    appendEdit(original, " two");
    expect(text(original)).toBe("base one two");
    expect(tracker.getHistory().undo).toHaveLength(2);
    expect(tracker.getHistory().redo).toHaveLength(0);

    const markdown = original.getMarkdown();
    const restored = mount(markdown);
    const result = restorePersistedHistory(restored, tracker.getHistory(), {
      currentSelection: original.state.selection.toJSON(),
    });
    expect(result.applied).toBe(true);
    expect(result.history.undo).toHaveLength(2);

    restored.commands.undo();
    expect(text(restored)).toBe("base one");
    restored.commands.undo();
    expect(text(restored)).toBe("base");
    restored.commands.redo();
    expect(text(restored)).toBe("base one");
    restored.commands.redo();
    expect(text(restored)).toBe("base one two");
  });

  it("persists a pending redo branch and restores both directions", () => {
    const original = mount("base");
    const tracker = track(original);
    appendEdit(original, " one");
    appendEdit(original, " two");
    original.commands.undo();
    expect(text(original)).toBe("base one");
    expect(tracker.getHistory().undo).toHaveLength(1);
    expect(tracker.getHistory().redo).toHaveLength(1);

    const restored = mount(original.getMarkdown());
    const result = restorePersistedHistory(restored, tracker.getHistory(), {
      currentSelection: original.state.selection.toJSON(),
    });
    expect(result.applied).toBe(true);
    expect(text(restored)).toBe("base one");
    restored.commands.undo();
    expect(text(restored)).toBe("base");
    restored.commands.redo();
    expect(text(restored)).toBe("base one");
    restored.commands.redo();
    expect(text(restored)).toBe("base one two");
  });

  it("restores selection and clears history on a non-history content reload", () => {
    const original = mount("base");
    const tracker = track(original);
    appendEdit(original, " one");
    original.commands.setTextSelection({ from: 1, to: 3 });
    const selection = original.state.selection.toJSON();

    const restored = mount("base one");
    restoreEditorSelection(restored, selection);
    expect(restored.state.selection.from).toBe(1);
    expect(restored.state.selection.to).toBe(3);

    setMarkdownContentWithoutHistory(original, "reloaded");
    expect(tracker.getHistory().undo).toEqual([]);
    expect(tracker.getHistory().redo).toEqual([]);
  });

  it("returns an empty history when persisted snapshots do not match the schema", () => {
    const restored = mount("base");
    const result = restorePersistedHistory(restored, {
      undo: [{ doc: { type: "not-a-node" }, selection: null }],
      redo: [],
    });
    expect(result.applied).toBe(false);
    expect(result.history.undo).toEqual([]);
    expect(text(restored)).toBe("base");
  });
});
