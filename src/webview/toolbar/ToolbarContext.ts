import { createContext, useContext } from "react";
import type { Editor } from "@tiptap/core";
import type { EditorState } from "./hooks/useEditorState";

export interface ToolbarContextValue {
  editor: Editor;
  editorState: EditorState;
}

export const ToolbarContext = createContext<ToolbarContextValue | null>(null);

export function useToolbarContext(): ToolbarContextValue {
  const ctx = useContext(ToolbarContext);
  if (!ctx) throw new Error("useToolbarContext must be used inside <Toolbar>");
  return ctx;
}
