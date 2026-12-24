/**
 * What the editor knows about the user's place in the note, for the
 * editor-context state file (spec 140): heading path, the block or selection
 * as Markdown, and 1-based body line numbers (the host adds the frontmatter's
 * lines). Pure over a TipTap editor.
 */

import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { getRangeAsMarkdown } from "../utils/copyMarkdown";
import { resolveCurrentBlock } from "./blockCommands";

export interface EditorContext {
  headingPath: string[];
  /** Markdown of the selection, or of the block when nothing is selected. */
  block?: string;
  /** 1-based body lines of `block`. */
  blockLines?: { start: number; end: number };
  cursorLine: number;
  selection?: { text: string; startLine: number; endLine: number };
}

/** Heading titles, outermost first, that are in force at `pos`. */
export function headingPathAt(doc: PMNode, pos: number): string[] {
  const stack: Array<{ level: number; title: string }> = [];
  doc.descendants((node, nodePos) => {
    if (nodePos >= pos) return false;
    if (node.type.name === "heading") {
      const level = Number(node.attrs.level) || 1;
      while (stack.length && stack[stack.length - 1].level >= level) {
        stack.pop();
      }
      const title = node.textContent.trim();
      if (title) stack.push({ level, title });
      return false;
    }
    return true;
  });
  return stack.map((h) => h.title);
}

function lineCount(markdown: string): number {
  return markdown === "" ? 0 : markdown.split("\n").length;
}

/** 1-based body line on which the top-level block holding `pos` starts. */
function blockStartLine(editor: Editor, blockFrom: number): number {
  if (blockFrom <= 0) return 1;
  const before = getRangeAsMarkdown(editor, 0, blockFrom);
  // Blocks are separated by one blank line.
  return lineCount(before.replace(/\n+$/, "")) + 2;
}

export function collectEditorContext(editor: Editor): EditorContext {
  const { from, to, empty } = editor.state.selection;
  const current = resolveCurrentBlock(editor);
  const headingPath = headingPathAt(editor.state.doc, from);
  let block: string | undefined;
  let blockLines: EditorContext["blockLines"];
  let cursorLine = 1;
  if (current) {
    const start = blockStartLine(editor, current.from);
    block = getRangeAsMarkdown(editor, current.from, current.to).trim();
    blockLines = { start, end: start + Math.max(0, lineCount(block) - 1) };
    cursorLine = start;
  }
  let selection: EditorContext["selection"];
  if (!empty) {
    const text = editor.state.doc.textBetween(from, to, "\n");
    selection = {
      text,
      startLine: blockLines?.start ?? cursorLine,
      endLine: blockLines?.end ?? cursorLine,
    };
  }
  return { headingPath, block, blockLines, cursorLine, selection };
}
