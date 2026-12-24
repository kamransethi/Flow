/**
 * Serialization Test Harness
 *
 * Boots a full-featured TipTap editor that mirrors the extension set used by
 * the production editor, so serialization round-trip tests exercise exactly
 * the same code paths as real users hit.
 *
 * Extensions included:
 *   - StarterKit (blockquote, bold, italic, code, strike, underline, …)
 *   - Table      (GFM tables with the project's custom table serializer)
 *   - TableKit   (table cells, rows, headers)
 *   - ListKit    (bullet list, ordered list, task list)
 *   - Link       (same renderMarkdown override as production: [text](href "title"))
 *   - Markdown   (TipTap Markdown extension, GFM mode + isolated Marked instance)
 *   - GitHubAlerts   (> [!NOTE] / CAUTION / WARNING …)
 *   - CustomTextStyle + TextColorMark  (<span style="color:…">)
 *   - WikilinkNode   ([[target]])
 *
 * Exposed API on window:
 *   window.editorAPI.isReady()        → boolean
 *   window.editorAPI.setMarkdown(md)  → void
 *   window.editorAPI.getMarkdown()    → string
 */

import {
  Editor,
  type AnyExtension,
  type MarkdownRendererHelpers,
} from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { Marked, marked as markedSingleton } from "marked";
import Link from "@tiptap/extension-link";
import { Table, TableKit, TableCell } from "@tiptap/extension-table";
import { ListKit } from "@tiptap/extension-list";
import { listItemWithHeading } from "../../../webview/extensions/listItemWithHeading";
import { underlineMarkdownTokenizer } from "../../../webview/extensions/underlineLegacySyntax";
import { GitHubAlerts } from "../../../webview/extensions/githubAlerts";
import { CustomImage } from "../../../webview/extensions/customImage";
import { ParagraphMarkdownFix } from "../../../webview/extensions/paragraphMarkdownFix";
import {
  CustomTextStyle,
  TextColorMark,
} from "../../../webview/extensions/textColor";
import { WikilinkNode } from "../../../webview/extensions/WikilinkNode";
import { renderTableToMarkdownWithBreaks } from "../../../webview/utils/tableMarkdownSerializer";

const editor = new Editor({
  element: document.getElementById("editor")!,
  extensions: [
    // GitHubAlerts must come before StarterKit so it intercepts blockquote tokens
    GitHubAlerts,
    // Mirror production editorExtensions.ts: underline saves as `<u>…</u>`.
    StarterKit.extend({
      addExtensions() {
        const parentExtensions: AnyExtension[] = this.parent?.() ?? [];
        return parentExtensions.map((extension) =>
          extension.name === "underline"
            ? extension.extend({
                markdownTokenizer: underlineMarkdownTokenizer(),
                renderMarkdown(
                  node: { content?: unknown },
                  h: MarkdownRendererHelpers,
                ) {
                  return `<u>${h.renderChildren(node as never)}</u>`;
                },
              })
            : extension,
        );
      },
    }).configure({
      link: false,
      bulletList: false,
      orderedList: false,
      listItem: false,
      taskList: false,
      taskItem: false,
      listKeymap: false,
      codeBlock: false,
      gapcursor: false,
    } as any),
    // Mirror production: intercepts image-only paragraph tokens so they keep
    // their paragraph wrapper (CustomImage is inline, not block).
    ParagraphMarkdownFix,
    // Mirror production editor.ts: Table.extend with custom serializer,
    // TableKit with table+tableCell disabled to avoid duplicate node names,
    // then TableCell.extend separately (same as production).
    Table.extend({
      renderMarkdown(node, h) {
        return renderTableToMarkdownWithBreaks(node, h);
      },
    }),
    TableKit.configure({
      table: false,
      tableCell: false,
    }),
    TableCell.extend({
      content: "block+",
    }),
    // Mirror production: ListItem allows a heading as the item's leading block,
    // and CustomImage is inline (images live inside paragraphs).
    ListKit.configure({ taskItem: { nested: true }, listItem: false }),
    listItemWithHeading(),
    CustomImage,
    Markdown.configure({
      marked: (() => {
        const m = new Marked();
        const OrigLexer = m.Lexer;
        m.Lexer = class extends (OrigLexer as any) {
          constructor(options?: object) {
            super(options ?? m.defaults);
          }
        } as typeof m.Lexer;
        return m;
      })() as unknown as typeof markedSingleton,
      markedOptions: { gfm: true, breaks: true },
    }),
    Link.configure({ openOnClick: false }).extend({
      inclusive() {
        return false;
      },
      renderMarkdown(node: any, h: any) {
        const href = node.attrs?.href || "";
        const title = node.attrs?.title || "";
        const text = h.renderChildren(node);
        return title ? `[${text}](${href} "${title}")` : `[${text}](${href})`;
      },
    }),
    CustomTextStyle,
    TextColorMark,
    WikilinkNode,
  ],
  content: "",
});

(window as any).editorAPI = {
  isReady: () => !editor.isDestroyed,

  setMarkdown(md: string) {
    editor.commands.setContent(md, { contentType: "markdown" } as any);
  },

  getMarkdown(): string {
    if (typeof (editor as any).getMarkdown === "function") {
      return (editor as any).getMarkdown() as string;
    }
    const mm = (editor as any).storage?.markdown;
    if (typeof mm?.getMarkdown === "function")
      return mm.getMarkdown() as string;
    if (typeof mm?.serialize === "function")
      return mm.serialize(editor.getJSON()) as string;
    return "";
  },

  /**
   * Insert markdown at the cursor — the paste path, not the load path.
   * Returns the thrown error message, or null on success: TipTap's
   * `insertContentAt` validates parsed content with `node.check()` and lets
   * ProseMirror's RangeError escape, which is what takes the real webview down.
   */
  insertMarkdown(md: string): string | null {
    try {
      editor.commands.insertContent(md, { contentType: "markdown" } as any);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  },

  /** Child node types of every listItem in the document, in order. */
  listItemChildTypes(): string[][] {
    const out: string[][] = [];
    editor.state.doc.descendants((node) => {
      if (node.type.name !== "listItem") return;
      const kids: string[] = [];
      node.forEach((child) => kids.push(child.type.name));
      out.push(kids);
    });
    return out;
  },
};

document.dispatchEvent(new CustomEvent("editor-ready"));
