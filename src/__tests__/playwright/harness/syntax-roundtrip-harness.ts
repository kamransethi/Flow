/**
 * Syntax Round-trip Harness (spec 120, FR-003)
 *
 * Boots TipTap with the PRODUCTION extension list (`buildEditorExtensions`,
 * the same call `editor.ts` makes) and the production load/save pipeline:
 *
 *   load: FrontmatterService.loadFromDocument →
 *         setContent(…, { contentType: "markdown" })        (editor.ts)
 *   save: getEditorMarkdownForSync → restoreFrontmatter     (editorSync.ts)
 *
 * HTML comment preservation is switched on, matching the production default
 * of `flow.preserveHtmlComments` (true).
 *
 * The lighter `editor-harness.ts` only carries a handful of extensions, so it
 * can't tell whether the editor's extended syntax (panels, <mark>, alerts,
 * wikilinks, comments, mermaid, toc) survives a real open/save.
 *
 * Exposed API on window:
 *   window.editorAPI.isReady()        → boolean
 *   window.editorAPI.setMarkdown(md)  → void   (production load path)
 *   window.editorAPI.getMarkdown()    → string (production save path)
 */

import { Editor } from "@tiptap/core";
import { common, createLowlight } from "lowlight";
import {
  buildEditorExtensions,
  setMarkdownContentWithoutHistory,
} from "../../../webview/core/editorExtensions";
import { createEditorState } from "../../../webview/core/editorState";
import { restoreFrontmatter } from "../../../webview/core/editorSync";
import { getEditorMarkdownForSync } from "../../../webview/utils/markdownSerialization";
import { tableRowActions } from "../../../webview/utils/tableMenuActions";
import { setPreserveHtmlComments } from "../../../webview/extensions/htmlComment";
import { onExtensionEvent } from "../../../webview/core/extensionEventBus";
// Spec 168: the OpenFlowKit conversions register on import (features/index.ts
// in production); the harness loads just these two.
import "../../../webview/features/mermaidToOfk";
import "../../../webview/features/ofkToDrawing";

// No extension bridge here: record linked-file requests (the .ofk backup) so
// specs can read them from `window.__createdFiles`.
const createdFiles: unknown[] = [];
(window as unknown as { __createdFiles: unknown[] }).__createdFiles =
  createdFiles;
onExtensionEvent("linkedContent:createFile", (p) => createdFiles.push(p));

export interface SyntaxRoundtripAPI {
  isReady(): boolean;
  setMarkdown(md: string): void;
  getMarkdown(): string;
  /** Current selection: JSON type ("text" | "node" | "gapcursor"), range, and context. */
  getSelection(): SelectionInfo;
  /** Place a caret (TextSelection) at `pos` and focus the editor. */
  setCaret(pos: number): void;
  /** Document positions of every node of `typeName`, in document order. */
  findNodes(typeName: string): number[];
  /** Type names of the top-level blocks. */
  topLevelTypes(): string[];
  /** Run a table row menu action (e.g. "row.insertAbove") exactly as the menu does. */
  runTableRowAction(id: string): boolean;
}

export interface SelectionInfo {
  type: string;
  from: number;
  to: number;
  /** Node type name for a node selection, else null. */
  node: string | null;
  /** Parent node type name at `from`. */
  parent: string;
  /** Text of the parent textblock at `from`. */
  parentText: string;
  /** Index of the top-level block containing `from`. */
  topIndex: number;
}

setPreserveHtmlComments(true);

const state = createEditorState();
const element = document.getElementById("editor");
if (!element) throw new Error("syntax-roundtrip harness: #editor missing");

const editor = new Editor({
  element,
  extensions: buildEditorExtensions({
    state,
    scheduleTocPaneSelectionRefresh: () => undefined,
    lowlight: createLowlight(common),
  }),
  editorProps: { attributes: { class: "markdown-editor" } },
});
state.editor = editor;

let ready = false;
editor.on("create", () => {
  ready = true;
  document.dispatchEvent(new CustomEvent("editor-ready"));
});
// `create` may already have fired synchronously in some TipTap versions.
if (editor.isInitialized) {
  ready = true;
  document.dispatchEvent(new CustomEvent("editor-ready"));
}

const api: SyntaxRoundtripAPI = {
  isReady: () => ready,
  setMarkdown(md: string): void {
    const body = state.frontmatterService.loadFromDocument(md);
    state.isUpdating = true;
    // The production load path (also records the spec 146 source map).
    setMarkdownContentWithoutHistory(editor, body);
    state.isUpdating = false;
  },
  getMarkdown(): string {
    const markdown = getEditorMarkdownForSync(editor, {
      compressTables: state.compressTables,
      trimBlankLines: state.trimBlankLines,
    });
    return restoreFrontmatter(
      markdown,
      state.frontmatterService.getRawYaml(),
      state.frontmatterService.getBodySeparator(),
    );
  },
  getSelection(): SelectionInfo {
    const sel = editor.state.selection;
    const json = sel.toJSON() as { type: string };
    const nodeSel = sel as { node?: { type: { name: string } } };
    return {
      type: json.type,
      from: sel.from,
      to: sel.to,
      node: nodeSel.node ? nodeSel.node.type.name : null,
      parent: sel.$from.parent.type.name,
      parentText: sel.$from.parent.textContent,
      topIndex: sel.$from.index(0),
    };
  },
  setCaret(pos: number): void {
    // view.focus() is synchronous; the `focus` command defers to a frame,
    // which would let the next key press land before the editor has focus.
    editor.view.focus();
    editor.commands.setTextSelection(pos);
  },
  findNodes(typeName: string): number[] {
    const out: number[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === typeName) out.push(pos);
    });
    return out;
  },
  runTableRowAction(id: string): boolean {
    const action = tableRowActions(editor).find((a) => a.id === id);
    if (!action) return false;
    action.run();
    return true;
  },
  topLevelTypes(): string[] {
    const out: string[] = [];
    editor.state.doc.forEach((node) => out.push(node.type.name));
    return out;
  },
};

(window as unknown as { editorAPI: SyntaxRoundtripAPI }).editorAPI = api;
