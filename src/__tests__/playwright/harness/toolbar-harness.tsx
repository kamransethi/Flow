/**
 * Main toolbar test harness for Playwright (spec 124).
 *
 * Mounts the real toolbar (`createFormattingToolbar`, the same entry the
 * webview uses) above a real TipTap editor, styled by the compiled webview
 * CSS, with no VS Code dependency. The frame width is set from the page.
 *
 * Exposed API (window.toolbarAPI):
 *   setWidth(px)            width of the editor frame (toolbar included)
 *   setAi(text, vision)     the AI switch (ADR 0016)
 *   setDirty(dirty)         unsaved changes, as the host reports them
 *   setHtml(html)           replace the document
 *   setCursor(pos)          collapsed selection at a document position
 *   blockStarts()           start position inside every top-level block
 *   visibleItems()          `data-toolbar-item` ids on the toolbar row
 *   iconOnly(id)            true when the item shows no label
 *   tableShape()            rows, columns and header cells of the first table
 *   openTableMenu(x, y, spell?)  the right-click table menu (spec 138)
 *   setTheme(theme)         "light" | "dark"
 *   isReady()
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import Image from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from "@tiptap/extension-table";
import { createFormattingToolbar } from "../../../webview/BubbleMenuView";
import { setAiState } from "../../../webview/core/aiState";
import { emitExtensionEvent } from "../../../webview/core/extensionEventBus";
// Registers table.openDialog (the grid picker), as features/index.ts does.
import "../../../webview/features/tableInsert";
import { createTableContextMenu } from "../../../webview/features/tableContextMenu";
import type { SpellCheckContext } from "../../../webview/features/contextMenuSections";

export interface ToolbarHarnessApi {
  setWidth(px: number): void;
  setAi(text: boolean, vision?: boolean): void;
  setDirty(dirty: boolean): void;
  setHtml(html: string): void;
  setCursor(pos: number): void;
  blockStarts(): number[];
  visibleItems(): string[];
  iconOnly(id: string): boolean;
  tableShape(): { rows: number; cols: number; headerCells: number } | null;
  openTableMenu(x: number, y: number, spell?: SpellCheckContext | null): void;
  setTheme(theme: "light" | "dark"): void;
  isReady(): boolean;
}

(window as unknown as { vscode: unknown }).vscode = { postMessage: () => {} };

const frame = document.getElementById("frame")!;
const host = document.getElementById("editor")!;
let ready = false;

const editor = new Editor({
  element: host,
  extensions: [
    StarterKit,
    Highlight,
    Image,
    TaskList,
    TaskItem.configure({ nested: true }),
    Table,
    TableRow,
    TableHeader,
    TableCell,
  ],
  content: "<p>Hello world</p>",
  onCreate: () => {
    ready = true;
  },
});

frame.insertBefore(createFormattingToolbar(editor), host);
const tableMenu = createTableContextMenu(editor);

const row = (): HTMLElement =>
  frame.querySelector<HTMLElement>(".toolbar-row")!;

const api: ToolbarHarnessApi = {
  setWidth(px) {
    frame.style.width = `${px}px`;
  },
  setAi(text, vision = false) {
    setAiState({ text, vision });
  },
  setDirty(dirty) {
    window.__docDirty = dirty;
    emitExtensionEvent("documentDirtyChange", { dirty });
  },
  setHtml(html) {
    editor.commands.setContent(html);
  },
  setCursor(pos) {
    editor.commands.setTextSelection(pos);
  },
  blockStarts() {
    const starts: number[] = [];
    editor.state.doc.forEach((node, offset) => {
      if (node.isTextblock) {
        starts.push(offset + 1);
        return;
      }
      let found = -1;
      node.descendants((child, pos) => {
        if (found < 0 && child.isTextblock) found = offset + 1 + pos + 1;
        return found < 0;
      });
      if (found >= 0) starts.push(found);
    });
    return starts;
  },
  visibleItems() {
    return Array.from(
      row().querySelectorAll<HTMLElement>("[data-toolbar-item]"),
    ).map((el) => el.dataset.toolbarItem ?? "");
  },
  iconOnly(id) {
    const el = row().querySelector(`[data-toolbar-item="${id}"]`);
    return Boolean(el && !el.querySelector(".ui-button-label"));
  },
  tableShape() {
    let shape: { rows: number; cols: number; headerCells: number } | null =
      null;
    editor.state.doc.descendants((node) => {
      if (shape) return false;
      if (node.type.name !== "table") return true;
      const first = node.firstChild;
      let headerCells = 0;
      first?.forEach((cell) => {
        if (cell.type.name === "tableHeader") headerCells++;
      });
      shape = {
        rows: node.childCount,
        cols: first?.childCount ?? 0,
        headerCells,
      };
      return false;
    });
    return shape;
  },
  openTableMenu(x, y, spell = null) {
    tableMenu.updateSpellContext(spell);
    tableMenu.show(x, y);
  },
  setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    document.body.dataset.theme = theme;
  },
  isReady: () => ready,
};
(window as unknown as { toolbarAPI: ToolbarHarnessApi }).toolbarAPI = api;
