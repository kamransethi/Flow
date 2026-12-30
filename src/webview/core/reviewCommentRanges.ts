import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import type { TextSelection } from "@tiptap/pm/state";

/**
 * Selection/range guards shared by the review-comment commands (spec 257).
 */

export function isTableCellParent($from: {
  node(depth: number): PMNode;
  depth: number;
}): boolean {
  for (let depth = $from.depth; depth > 0; depth--) {
    const name = $from.node(depth).type.name;
    if (name === "tableCell" || name === "tableHeader") return true;
  }
  return false;
}

export function ancestorInFrontmatter($from: TextSelection["$from"]): boolean {
  for (let depth = $from.depth; depth >= 0; depth--) {
    const name = $from.node(depth).type.name;
    if (name === "frontmatter" || name === "yaml") return true;
  }
  return false;
}

export function selectionHasCode(editor: Editor): boolean {
  const { selection, storedMarks } = editor.state;
  if (selection.$from.parent.type.name === "codeBlock") return true;
  const marks = storedMarks ?? selection.$from.marks();
  if (marks.some((mark) => mark.type.name === "code")) return true;
  let hasCode = false;
  editor.state.doc.nodesBetween(selection.from, selection.to, (node) => {
    if (node.type.name === "codeBlock") {
      hasCode = true;
      return false;
    }
    if (node.isText && node.marks.some((m) => m.type.name === "code")) {
      hasCode = true;
      return false;
    }
    return true;
  });
  return hasCode;
}

export function rangeHasCode(
  editor: Editor,
  range: { from: number; to: number },
): boolean {
  const { state } = editor;
  const $from = state.doc.resolve(range.from);
  if ($from.parent.type.spec.code || $from.parent.type.name === "codeBlock") {
    return true;
  }
  const codeMark = state.schema.marks.code;
  if (!codeMark) return false;
  return (
    state.doc.rangeHasMark(range.from, range.to, codeMark) ||
    Boolean(codeMark.isInSet($from.marks()))
  );
}
