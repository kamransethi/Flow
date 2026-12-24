/**
 * Block menu test harness for Playwright.
 *
 * A TipTap editor with the real margin handle ("+" and grip), the slash menu
 * and the block menu, styled by the compiled webview CSS, with no VS Code
 * dependency.
 *
 * Exposed API:
 *   window.editorAPI.setHtml(html: string): void
 *   window.editorAPI.getBlocks(): string[]       tag + text of each top-level block
 *   window.editorAPI.openInsertMenu(): void      the block menu under the caret, as Insert does
 *   window.editorAPI.isReady(): boolean
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { openBlockMenu } from "../../../webview/core/blockMenu";
import { CommandRegistry } from "../../../webview/extensions/CommandRegistry";
import { createBlockHandleExtension } from "../../../webview/extensions/blockHandle";

export interface BlockMenuHarnessApi {
  setHtml(html: string): void;
  getBlocks(): string[];
  openInsertMenu(): void;
  isReady(): boolean;
}

(window as unknown as { vscode: unknown }).vscode = { postMessage: () => {} };

let ready = false;

const editor = new Editor({
  element: document.getElementById("editor")!,
  extensions: [StarterKit, createBlockHandleExtension(), CommandRegistry],
  content: "<p>First</p><p>Second</p><p>Third</p>",
  onCreate: () => {
    ready = true;
  },
});

const api: BlockMenuHarnessApi = {
  setHtml(html) {
    editor.commands.setContent(html);
  },
  getBlocks() {
    const blocks: string[] = [];
    editor.state.doc.forEach((node) => {
      const level = node.attrs.level ? String(node.attrs.level) : "";
      blocks.push(`${node.type.name}${level}:${node.textContent}`);
    });
    return blocks;
  },
  openInsertMenu() {
    const { from } = editor.state.selection;
    const c = editor.view.coordsAtPos(from);
    const anchor = new DOMRect(c.left, c.top, 0, c.bottom - c.top);
    openBlockMenu({ editor, anchor, surface: "blockMenu" });
  },
  isReady: () => ready,
};
(window as unknown as { editorAPI: BlockMenuHarnessApi }).editorAPI = api;
