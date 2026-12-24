/**
 * TipTap Test Harness for Playwright Component Tests
 *
 * Initializes a headless TipTap editor with the same table+list extensions
 * used in production and exposes a minimal API on `window` for Playwright
 * to drive without any VS Code dependency.
 *
 * Exposed API:
 *   window.editorAPI.setMarkdown(md: string): void
 *   window.editorAPI.getMarkdown(): string
 *   window.editorAPI.runCommand(name: string, ...args: any[]): boolean
 *   window.editorAPI.isReady(): boolean
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { TableKit, Table } from "@tiptap/extension-table";
import { ListKit } from "@tiptap/extension-list";
import Paragraph from "@tiptap/extension-paragraph";
import Link from "@tiptap/extension-link";
import { OrderedListMarkdownFix } from "../../../webview/extensions/orderedListMarkdownFix";
import { TaskItemClipboardFix } from "../../../webview/extensions/taskItemClipboardFix";
import { renderTableToMarkdownWithBreaks } from "../../../webview/utils/tableMarkdownSerializer";
import { buildTableCellBlocks } from "../../../webview/utils/tableCellListParser";
import type {
  JSONContent,
  MarkdownParseHelpers,
  MarkdownToken,
} from "@tiptap/core";
import { showIconPicker } from "../../../webview/utils/iconPicker";
import type { IconPickerContext, IconSetId } from "../../../shared/iconRef";

// ---------------------------------------------------------------------------
// Table extension with production-identical renderMarkdown + parseMarkdown + parseHTML
// ---------------------------------------------------------------------------

type TableCellToken = { tokens: unknown[]; align?: string | null };
type TableMarkdownToken = MarkdownToken & {
  align?: (string | null)[];
  header?: TableCellToken[];
  rows?: TableCellToken[][];
};

function normalizeAlign(value: unknown): "left" | "right" | "center" | null {
  return value === "left" || value === "right" || value === "center"
    ? value
    : null;
}

function createTableExtension() {
  return Table.extend({
    renderMarkdown(node: any, h: any) {
      return renderTableToMarkdownWithBreaks(node, h);
    },
    parseMarkdown(token: MarkdownToken, h: MarkdownParseHelpers) {
      const tableToken = token as TableMarkdownToken;
      const rows: JSONContent[] = [];
      const alignments = Array.isArray(tableToken.align)
        ? tableToken.align
        : [];

      if (tableToken.header) {
        const headerCells: JSONContent[] = [];
        tableToken.header.forEach((cell, index) => {
          const align = normalizeAlign(alignments[index] ?? cell.align);
          headerCells.push(
            h.createNode(
              "tableHeader",
              align ? { align } : undefined,
              buildTableCellBlocks(h.parseInline(cell.tokens as any)),
            ),
          );
        });
        rows.push(h.createNode("tableRow", undefined, headerCells));
      }

      if (tableToken.rows) {
        tableToken.rows.forEach((row) => {
          const bodyCells: JSONContent[] = [];
          row.forEach((cell, index) => {
            const align = normalizeAlign(alignments[index] ?? cell.align);
            bodyCells.push(
              h.createNode(
                "tableCell",
                align ? { align } : undefined,
                buildTableCellBlocks(h.parseInline(cell.tokens as any)),
              ),
            );
          });
          rows.push(h.createNode("tableRow", undefined, bodyCells));
        });
      }

      return h.createNode("table", undefined, rows);
    },
    parseHTML() {
      return [
        {
          tag: "table",
          contentElement(node: HTMLElement) {
            node
              .querySelectorAll(":scope > colgroup")
              .forEach((el) => el.remove());
            const sections = node.querySelectorAll(
              ":scope > thead, :scope > tbody, :scope > tfoot",
            );
            for (const section of Array.from(sections)) {
              while (section.firstChild) {
                node.insertBefore(section.firstChild, section);
              }
              section.remove();
            }
            return node;
          },
        },
      ];
    },
  }).configure({ resizable: false });
}

// ---------------------------------------------------------------------------
// Editor initialisation
// ---------------------------------------------------------------------------

const mountEl = document.getElementById("editor")!;

const editor = new Editor({
  element: mountEl,
  // Mirror production: TipTap tags the ProseMirror root with `markdown-editor`
  // (see src/webview/editor.ts). Visual-regression pages rely on this class so
  // the scoped editor stylesheet rules apply.
  editorProps: { attributes: { class: "markdown-editor" } },
  extensions: [
    StarterKit.configure({
      paragraph: false,
      bulletList: false,
      orderedList: false,
      listItem: false,
      listKeymap: false,
      link: false,
    }),
    Paragraph,
    Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
    createTableExtension(),
    TableKit.configure({ table: false }),
    ListKit.configure({ taskItem: false, orderedList: false }),
    TaskItemClipboardFix.configure({ nested: true }),
    OrderedListMarkdownFix,
    Link.configure({ openOnClick: false }).extend({
      inclusive() {
        return false;
      },
      renderMarkdown(node: any, h: any) {
        const href = node.attrs?.href || "";
        const text = h.renderChildren(node);
        if (href.startsWith("<") && href.endsWith(">")) {
          return `[${text}](${href})`;
        }
        if (/\s/.test(href)) {
          return `[${text}](<${href}>)`;
        }
        return `[${text}](${href})`;
      },
    }),
  ],
  content: "",
});

// ---------------------------------------------------------------------------
// Public API exposed to Playwright
// ---------------------------------------------------------------------------

interface EditorAPI {
  isReady(): boolean;
  setMarkdown(md: string): void;
  getMarkdown(): string;
  /** Run a TipTap command by name with optional arguments. Returns success boolean. */
  runCommand(name: string, ...args: unknown[]): boolean;
  /** Place cursor at the start of a cell whose text contains `cellText`. */
  focusCell(cellText: string): boolean;
  /** Insert text at current cursor position. */
  insertText(text: string): void;
  /** Directly trigger the Tab-key indent handler for the current line (bypasses keyboard dispatch). */
  indentBulletLine(): boolean;
  /** Directly trigger the Shift+Tab dedent handler for the current line (bypasses keyboard dispatch). */
  dedentBulletLine(): boolean;
}

function preprocessMarkdownLinks(md: string): string {
  // Wrap bare-space hrefs in angle brackets so marked parses them as links.
  // CommonMark requires <...> around hrefs that contain spaces.
  return md.replace(
    /\[([^\]]*)\]\(([^<>()\n]*\s[^<>()\n]*)\)/g,
    (_, text, href) => `[${text}](<${href.trim()}>)`,
  );
}

(window as any).editorAPI = {
  isReady(): boolean {
    return !editor.isDestroyed;
  },

  setMarkdown(md: string): void {
    editor.commands.setContent(preprocessMarkdownLinks(md), {
      contentType: "markdown",
    } as any);
  },

  getMarkdown(): string {
    return (editor as any).getMarkdown();
  },

  runCommand(name: string, ...args: unknown[]): boolean {
    const cmd = (editor.commands as any)[name];
    if (typeof cmd !== "function") {
      console.warn(`[harness] Unknown command: ${name}`);
      return false;
    }
    return cmd(...args);
  },

  focusCell(cellText: string): boolean {
    let found = false;
    editor.state.doc.descendants((node, pos) => {
      if (found) return false;
      if (node.isText && node.text?.includes(cellText)) {
        editor.commands.setTextSelection(pos);
        editor.view.focus();
        found = true;
        return false;
      }
      return true;
    });
    return found;
  },

  indentBulletLine(): boolean {
    // Simulate Tab key by dispatching a keydown event directly to the editor view
    const event = new KeyboardEvent("keydown", {
      key: "Tab",
      code: "Tab",
      bubbles: true,
      cancelable: true,
    });
    return editor.view.dom.dispatchEvent(event);
  },

  dedentBulletLine(): boolean {
    const event = new KeyboardEvent("keydown", {
      key: "Tab",
      code: "Tab",
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    return editor.view.dom.dispatchEvent(event);
  },

  insertText(text: string): void {
    editor.commands.insertContent(text);
  },
} satisfies EditorAPI;

// ── Icon picker bridge (spec 121) ───────────────────────────────────────────
// mount(sets, current, context) adds a focusable anchor button
// (#icon-picker-anchor) whose click opens the real picker; picks/removals are
// recorded in `events`. Re-mounting replaces the anchor but keeps the
// picker's in-memory state (recents + remembered views), so a spec can pick,
// re-mount with another `current` and reopen. There is no host: the webview
// state module applies each pick locally (optimistic update), which is what
// the remembered-view specs exercise. Icon assets come from harness/icons/
// (window.flowIconAssetsBaseUri, set in index.html).
interface IconPickerHarnessAPI {
  mount(
    sets: IconSetId[],
    current?: string | null,
    context?: IconPickerContext,
  ): void;
  events: string[];
}
const iconPickerAPI: IconPickerHarnessAPI = {
  events: [],
  mount(sets, current = null, context) {
    document.getElementById("icon-picker-anchor")?.remove();
    const anchor = document.createElement("button");
    anchor.id = "icon-picker-anchor";
    anchor.type = "button";
    anchor.textContent = "Pick icon";
    anchor.addEventListener("click", () =>
      showIconPicker(anchor, {
        sets,
        current,
        context,
        allowRemove: true,
        onSelect: (id) => iconPickerAPI.events.push(`select:${id}`),
        onRemove: () => iconPickerAPI.events.push("remove"),
      }),
    );
    document.body.prepend(anchor);
  },
};
(window as unknown as { iconPickerAPI: IconPickerHarnessAPI }).iconPickerAPI =
  iconPickerAPI;

// Signal readiness to Playwright
document.dispatchEvent(new CustomEvent("editor-ready"));
