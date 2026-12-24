import { memo } from "react";
import type { Editor } from "@tiptap/core";
import type { AiAvailability } from "../../../shared/aiAvailability";
import { useAiState } from "../hooks/useAiState";
import { useEditorState } from "../hooks/useEditorState";
import { ToolbarContext } from "../ToolbarContext";
import { selectionBarMode } from "../selectionBarModel";
import {
  imageBarGroups,
  selectedImage,
  tableBarGroups,
  textBarGroups,
} from "../selectionBarItems";
import type { ToolbarGroupConfig } from "../toolbarTypes";
import { ToolbarGroupView } from "./ToolbarItems";

function barGroups(editor: Editor, ai: AiAvailability): ToolbarGroupConfig[] {
  switch (selectionBarMode(editor)) {
    case "text":
      return textBarGroups(editor, ai);
    case "table":
      return tableBarGroups(editor);
    case "image":
      return imageBarGroups(editor, selectedImage(editor), ai);
    default:
      return [];
  }
}

/** The contents of the floating selection bar; the bubble menu positions it. */
export const SelectionBar = memo(function SelectionBar({
  editor,
}: {
  editor: Editor;
}) {
  const editorState = useEditorState(editor);
  const ai = useAiState();
  return (
    <ToolbarContext.Provider value={{ editor, editorState }}>
      {barGroups(editor, ai).map((group) => (
        <ToolbarGroupView key={group.id} group={group} />
      ))}
    </ToolbarContext.Provider>
  );
});
