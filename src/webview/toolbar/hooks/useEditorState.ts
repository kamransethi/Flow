import { onExtensionEvent } from "../../core/extensionEventBus";
import { useEffect, useState } from "react";
import type { Editor } from "@tiptap/core";

export interface EditorState {
  focused: boolean;
  /** Increments on every selection, transaction or dirty change; use it as a render signal. */
  rev: number;
}

const refreshers = new Set<() => void>();

/** Re-renders every mounted toolbar, for state the editor does not announce. */
export function refreshToolbars(): void {
  refreshers.forEach((refresh) => refresh());
}

/**
 * Subscribes to TipTap editor events and returns a stable EditorState.
 * Components read editor.isActive() / isEnabled() directly on each render;
 * this hook just ensures they re-render when editor state changes.
 */
export function useEditorState(editor: Editor): EditorState {
  const [state, setState] = useState<EditorState>({ focused: false, rev: 0 });

  useEffect(() => {
    const bump = (focused?: boolean) =>
      setState((prev) => ({
        focused: focused ?? prev.focused,
        rev: prev.rev + 1,
      }));

    const onChange = () => bump();
    const onFocus = (detail: { focused: boolean }) => bump(detail.focused);
    const onDirty = () => bump();

    refreshers.add(onChange);
    editor.on("selectionUpdate", onChange);
    editor.on("transaction", onChange);
    const offFocus = onExtensionEvent("editorFocusChange", onFocus);
    const offDirty = onExtensionEvent("documentDirtyChange", onDirty);

    return () => {
      refreshers.delete(onChange);
      editor.off("selectionUpdate", onChange);
      editor.off("transaction", onChange);
      offFocus();
      offDirty();
    };
  }, [editor]);

  return state;
}
