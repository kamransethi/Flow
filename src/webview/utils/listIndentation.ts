/**
 * Nested-list indentation setting shared by the Markdown serializer and the
 * webview settings reader. The manager reads this when the editor is built,
 * and the setter updates an already-open editor's manager live.
 */

import type { Editor } from "@tiptap/core";

export type ListIndentSpaces = "2" | "4";

let listIndentSize: 2 | 4 = 2;

export function getListIndentSize(): 2 | 4 {
  return listIndentSize;
}

export function applyListIndentSpaces(
  value: unknown,
  editor?: Editor | null,
): void {
  const size = value === "4" ? 4 : value === "2" ? 2 : undefined;
  if (size === undefined) return;
  listIndentSize = size;
  if (editor) {
    const manager = editor.markdown as unknown as
      { indentSize?: number } | undefined;
    if (manager && typeof manager === "object" && "indentSize" in manager) {
      manager.indentSize = size;
    }
  }
}
