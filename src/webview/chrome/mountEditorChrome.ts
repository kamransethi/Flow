import type { Editor } from "@tiptap/core";
import type { EditorState } from "../core/editorState";
import { openSettingsOverlay } from "../settingsOverlay";
import { createEditorStatusbar } from "./editorStatusbar";
import { createEditorTitlebar } from "./editorTitlebar";

/** Mounts the Flow shell header, ribbon toolbar and per-document status strip. */
export function mountEditorChrome(
  state: EditorState,
  editorContainer: HTMLElement | null,
  editor: Editor,
): void {
  const toolbar = state.ui.formattingToolbar;
  const parent = editorContainer?.parentElement;
  if (!editorContainer || !parent || !toolbar) return;
  parent.insertBefore(toolbar, editorContainer);
  const titlebar = createEditorTitlebar({
    onSettings: () => void openSettingsOverlay(),
  });
  const statusbar = createEditorStatusbar();
  parent.insertBefore(titlebar.el, toolbar);
  editorContainer.after(statusbar.el);
  state.ui.editorTitlebar = titlebar;
  state.ui.editorStatusbar = statusbar;
  statusbar.updateFromEditor(editor, state);
}
