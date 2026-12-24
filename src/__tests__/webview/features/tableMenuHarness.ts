/**
 * Shared setup for the spec 138 table menu tests: a real TipTap editor with the
 * production table cell attributes and table Markdown serializer, plus DOM
 * helpers over the opened context menu. Not a test file.
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from "@tiptap/extension-table";
import { tableCellAttributes } from "../../../webview/extensions/tableCellAttributes";
import { renderTableToMarkdownWithBreaks } from "../../../webview/utils/tableMarkdownSerializer";

export const TABLE_HTML =
  "<table>" +
  "<tr><th><p>H1</p></th><th><p>H2</p></th><th><p>H3</p></th></tr>" +
  "<tr><td><p>B1</p></td><td><p>B2</p></td><td><p>B3</p></td></tr>" +
  "<tr><td><p>C1</p></td><td><p>C2</p></td><td><p>C3</p></td></tr>" +
  "</table>";

/**
 * The menu hands focus back to the editor, so ProseMirror scrolls the
 * selection into view on the next transaction (undo). jsdom has no
 * `Range.getClientRects`; same stub as blockHandle.test.ts.
 */
function stubRangeRects(): void {
  const empty = {
    length: 0,
    item: () => null,
    [Symbol.iterator]: [][Symbol.iterator],
  };
  Range.prototype.getClientRects = () => empty as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
}

export function createTableEditor(content: string = TABLE_HTML): Editor {
  stubRangeRects();
  const element = document.body.appendChild(document.createElement("div"));
  return new Editor({
    element,
    extensions: [
      StarterKit,
      Markdown,
      Table.extend({
        renderMarkdown(node, h) {
          return renderTableToMarkdownWithBreaks(node, h);
        },
      }),
      TableRow,
      TableHeader.extend({
        content: "block+",
        addAttributes: tableCellAttributes,
      }),
      TableCell.extend({
        content: "block+",
        addAttributes: tableCellAttributes,
      }),
    ],
    content,
  });
}

/** Put the cursor inside the cell whose text is `text`. */
export function cursorIn(editor: Editor, text: string): void {
  let target = -1;
  editor.state.doc.descendants((node, pos) => {
    if (node.isText && node.text === text) target = pos + 1;
  });
  if (target < 0) throw new Error(`No cell text ${text}`);
  editor.commands.setTextSelection(target);
}

/** Cell text of every row, e.g. [["H1","H2"],["B1","B2"]]. */
export function rowsOf(editor: Editor): string[][] {
  const rows: string[][] = [];
  editor.state.doc.descendants((node) => {
    if (node.type.name !== "tableRow") return;
    const cells: string[] = [];
    node.forEach((c) => cells.push(c.textContent));
    rows.push(cells);
    return false;
  });
  return rows;
}

export function tableCount(editor: Editor): number {
  let n = 0;
  editor.state.doc.descendants((node) => {
    if (node.type.name === "table") n++;
  });
  return n;
}

export const rootMenu = (): HTMLElement =>
  document.querySelector<HTMLElement>('[role="menu"]')!;

export const strip = (): HTMLElement | null =>
  document.querySelector<HTMLElement>(
    '[role="group"][aria-label="Table structure"]',
  );

export const stripButtons = (): HTMLElement[] =>
  Array.from(strip()?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);

export const stripButton = (label: string): HTMLElement => {
  const found = stripButtons().find(
    (b) => b.getAttribute("aria-label") === label,
  );
  if (!found) throw new Error(`No strip button ${label}`);
  return found;
};

/** Visible text of a menu entry (label only, not the reason or shortcut). */
export const entryText = (el: Element): string =>
  el.querySelector(".ui-menu-text")?.textContent ?? el.textContent ?? "";

/** Root menu children as a flat outline: strip, "|" or the entry label. */
export function outline(): string[] {
  return Array.from(rootMenu().children).map((c) => {
    if (c.getAttribute("role") === "group") return "strip";
    if (c.classList.contains("ui-menu-separator")) return "|";
    return entryText(c);
  });
}

/** Root-menu entry (not strip, not submenu content) by exact label. */
export function rootItem(label: string): HTMLElement {
  const found = Array.from(rootMenu().children).find(
    (c) => c.getAttribute("role") !== "group" && entryText(c) === label,
  ) as HTMLElement | undefined;
  if (!found) throw new Error(`No menu entry ${label}`);
  return found;
}

/** Open a submenu by keyboard-style click and return its entries. */
export function openSubmenu(label: string): HTMLElement[] {
  rootItem(label).click();
  const menus = document.querySelectorAll<HTMLElement>('[role="menu"]');
  const sub = menus[menus.length - 1];
  return Array.from(sub.querySelectorAll<HTMLElement>(".ui-menu-item"));
}
