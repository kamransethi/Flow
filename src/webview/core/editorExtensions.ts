/**
 * Author: Flux Software
 *
 * TipTap extension array for the markdown editor.
 * Extracted from editor.ts to reduce the size of the god object.
 * Import buildEditorExtensions and call it during editor initialization.
 */

import { selectionBarMode } from "../toolbar/selectionBarModel";
import StarterKit from "@tiptap/starter-kit";
import { Markdown, MarkdownManager } from "@tiptap/markdown";
import {
  TableKit,
  Table,
  TableCell,
  TableHeader,
} from "@tiptap/extension-table";
import {
  TableOfContents,
  type TableOfContentData,
} from "@tiptap/extension-table-of-contents";
import { BulletList, ListKit, TaskList } from "@tiptap/extension-list";
import Link from "@tiptap/extension-link";
import Code from "@tiptap/extension-code";
import { BubbleMenu as BubbleMenuExtension } from "@tiptap/extension-bubble-menu";
import CharacterCount from "@tiptap/extension-character-count";
import Placeholder from "@tiptap/extension-placeholder";
import Highlight from "@tiptap/extension-highlight";
import Gapcursor from "@tiptap/extension-gapcursor";
import { tableCellAttributes } from "../extensions/tableCellAttributes";
import { underlineMarkdownTokenizer } from "../extensions/underlineLegacySyntax";
import { listItemWithHeading } from "../extensions/listItemWithHeading";
import { marked as markedInstance, Marked } from "marked";
// Register all content renderers (side-effect imports)
import "../extensions/contentRenderers/bpmnRenderer";
import "../extensions/contentRenderers/dmnRenderer";
import "../extensions/contentRenderers/formRenderer";
import "../extensions/contentRenderers/ofkRenderer";
import "../extensions/contentRenderers/spreadsheetRenderer";
import "../extensions/contentRenderers/excalidrawRenderer";
import "../extensions/contentRenderers/mermaidRenderer";
import "../extensions/contentRenderers/cliDiagramRenderer";
import "../extensions/contentRenderers/drawioRenderer";
import "../extensions/contentRenderers/documentRenderer";
import {
  normalizeBlankLineGreedyTokens,
  type MarkedToken,
} from "../utils/markedLexerNormalizer";
import { recordLoadedSource } from "../utils/blockSourceMap";
import { EditorState } from "@tiptap/pm/state";
import {
  registerMarkedInstance,
  getMarkedBreaksOption,
} from "../extensions/softLineBreaks";
import { renderTableToMarkdownWithBreaks } from "../utils/tableMarkdownSerializer";
import { installMinimalMarkdownEscaper } from "../utils/markdownEscaper";
import { installHtmlTokenSchemaCache } from "../utils/htmlTokenSchemaCache";
import { getListIndentSize } from "../utils/listIndentation";
import { withHardBreakMarker } from "../extensions/hardBreakMarkdown";
import { buildTableCellBlocks } from "../utils/tableCellListParser";
import { injectPanelIcons } from "../utils/panelCellIcon";
import { shouldAutoLink } from "../utils/linkValidation";
import { parseLinkMarkdownToken } from "../extensions/MarkdownFileLinkNode";
import {
  renderMarkdownImageLink,
  renderMarkdownLink,
} from "../utils/markdownLink";
import {
  EXTENSIONS_BEFORE_HIGHLIGHT,
  EXTENSIONS_BEFORE_DRAGHANDLE,
  EXTENSIONS_BEFORE_STARTERKIT,
  EXTENSIONS_BEFORE_MARKDOWN,
  EXTENSIONS_BEFORE_LINK,
  EXTENSIONS_BEFORE_BUBBLEMENU,
  EXTENSIONS_BEFORE_GAPCURSOR,
  EXTENSIONS_AFTER_GAPCURSOR,
} from "../extensions/index";
import type { TocPaneAnchor } from "./controllerTypes";
import {
  InputRule,
  markInputRule,
  type AnyExtension,
  type Editor,
  type MarkdownParseHelpers,
  type MarkdownRendererHelpers,
  type MarkdownToken,
} from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import { PresentationModeExtension } from "../features/presentation";
import { PageViewExtension } from "./pageViewPlugin";
import type { EditorExtensionContext } from "./tipTapPlugin";
import { registerSettingsListener } from "./featureRegistry";
import { stripObsidianComments } from "../../shared/reviewComments";
import { notifyHistoryReset } from "./editorViewState";

export type { EditorExtensionContext };

// Minimal, context-aware text escaping on save (spec 135, ADR 0005).
// `?.`: some unit tests module-mock @tiptap/markdown.
installMinimalMarkdownEscaper(MarkdownManager?.prototype);
// One schema per manager for inline HTML (`<br>`, `<span>`), not one per token.
installHtmlTokenSchemaCache(MarkdownManager?.prototype);

// Subscribe at module load: the first settings update arrives before the editor is built.
for (const segment of [
  EXTENSIONS_BEFORE_HIGHLIGHT,
  EXTENSIONS_BEFORE_DRAGHANDLE,
  EXTENSIONS_BEFORE_STARTERKIT,
  EXTENSIONS_BEFORE_MARKDOWN,
  EXTENSIONS_BEFORE_LINK,
  EXTENSIONS_BEFORE_BUBBLEMENU,
  EXTENSIONS_BEFORE_GAPCURSOR,
  EXTENSIONS_AFTER_GAPCURSOR,
]) {
  for (const plugin of segment) {
    // `?.`: unit tests mock extension modules without a `plugin` export.
    if (plugin?.onSettings) {
      registerSettingsListener(plugin.name, plugin.onSettings);
    }
  }
}

/**
 * Normalize the addProseMirrorPlugins return value of each extension.
 * TipTap v3 expects an array but some extensions return a single plugin.
 */
function normalizeExtensionPluginList(extension: any): any {
  if (!extension || typeof extension.extend !== "function") return extension;

  return extension.extend({
    addProseMirrorPlugins(this: any) {
      const baseResult = this.parent?.();

      if (baseResult == null) return [];
      if (Array.isArray(baseResult)) return baseResult;

      console.warn(
        "[Flow] Normalized non-array plugin return for extension:",
        extension.name || this.name || "unknown",
      );
      return [baseResult];
    },
  });
}

/** Expand a plugin segment into TipTap extension instances. */
function buildSegment(
  plugins: readonly import("./tipTapPlugin").TipTapPlugin[],
  ctx: EditorExtensionContext,
): any[] {
  return plugins.flatMap((p) => {
    const result = p.build(ctx);
    return Array.isArray(result) ? result : [result];
  });
}

type TableCellToken = { tokens: MarkedToken[]; align?: string | null };
type TableMarkdownToken = MarkdownToken & {
  align?: (string | null)[];
  header?: TableCellToken[];
  rows?: TableCellToken[][];
};

function normalizeTableCellAlign(
  value: unknown,
): "left" | "right" | "center" | null {
  return value === "left" || value === "right" || value === "center"
    ? value
    : null;
}

/** `==text==` typed at the end of a run (the upstream Highlight input rule). */
const HIGHLIGHT_INPUT_REGEX = /(?:^|\s)(==(?!\s+==)((?:[^=]+))==(?!\s+==))$/;

/** `[ ] ` / `[x] ` typed at the start of a bullet item's first paragraph. */
const BULLET_TO_TASK_INPUT_REGEX = /^\s*\[([ xX])?\]\s$/;

/**
 * Placeholder text for an empty block (T-08). The empty-document prompt wins;
 * an empty heading names its level; any other current empty block gets the
 * slash-menu hint.
 */
export function editorPlaceholderText({
  editor,
  node,
}: {
  editor: Editor;
  node: ProseMirrorNode;
}): string {
  if (!isProsePlaceholderBlock(node)) return "";
  if (editor.isEmpty) return "Start writing, or type / for blocks";
  if (node.type.name === "heading") return `Heading ${node.attrs.level}`;
  return "Type / for blocks";
}

/**
 * Only prose textblocks show a placeholder. Diagram and document cards
 * (`linkedContent`, `ofk`, `mermaid`, …) are textblocks too, so without this
 * guard an empty card gets "Type / for blocks" painted over its header.
 */
function isProsePlaceholderBlock(node: ProseMirrorNode): boolean {
  return node.type.name === "paragraph" || node.type.name === "heading";
}

/** `emptyNodeClass` for the Placeholder extension: cards get no class. */
export function emptyPlaceholderClass({
  node,
}: {
  node: ProseMirrorNode;
}): string {
  return isProsePlaceholderBlock(node) ? "is-empty" : "";
}

/**
 * Replace the whole document with Markdown without recording an undo step,
 * so Undo straight after opening (or after an external reload) cannot empty
 * the editor or revert to stale content (T-03). `setMeta` and `setContent`
 * run in one chain, so the meta lands on the same transaction.
 */
export function setMarkdownContentWithoutHistory(
  editor: Editor,
  markdown: string,
): void {
  editor
    .chain()
    .setMeta("addToHistory", false)
    .setContent(markdown, {
      contentType: "markdown",
    })
    .run();
  // A fresh EditorState initializes the history plugin empty, so undo/redo
  // from before an external reload cannot map old steps onto the new doc.
  const view = (
    editor as unknown as {
      view?: {
        updateState?: (state: EditorState) => void;
      };
    }
  ).view;
  if (typeof view?.updateState === "function") {
    const oldState = editor.state;
    const oldFields = oldState as unknown as Record<string, unknown>;
    const keyOf = (plugin: unknown): string =>
      (plugin as { key?: string }).key ?? "";
    const historyPlugin = oldState.plugins.find((plugin) => {
      const value = oldFields[keyOf(plugin)] as
        { done?: unknown; undone?: unknown } | undefined;
      return (
        value !== null &&
        typeof value === "object" &&
        "done" in value &&
        "undone" in value
      );
    });
    if (historyPlugin) {
      const fresh = EditorState.create({
        schema: oldState.schema,
        doc: oldState.doc,
        selection: oldState.selection,
        storedMarks: oldState.storedMarks,
        plugins: oldState.plugins,
      });
      const freshFields = fresh as unknown as Record<string, unknown>;
      for (const plugin of oldState.plugins) {
        const key = keyOf(plugin);
        if (plugin === historyPlugin || !key) continue;
        if (Object.prototype.hasOwnProperty.call(oldFields, key)) {
          freshFields[key] = oldFields[key];
        }
      }
      view.updateState(fresh);
    }
  }
  // Spec 146: the RAW text is the baseline the save path splices untouched
  // blocks from; every full load (open, external reload, revert) resets it.
  recordLoadedSource(editor, markdown);
  // Spec 235: a full reload clears native history, so drop persisted snapshots.
  notifyHistoryReset(editor);
}

/**
 * Typing `[ ] ` (or `[x] `) at the start of a bullet item turns that item into
 * a task item. Without this, `- ` fires the bullet rule first and the task
 * rule cannot wrap inside a list item, leaving literal `[ ] ` text.
 */
function bulletItemToTaskItemInputRule(): InputRule {
  return new InputRule({
    find: BULLET_TO_TASK_INPUT_REGEX,
    handler: ({ state, range, match }) => {
      const $from = state.doc.resolve(range.from);
      if ($from.depth < 3) return null;
      const listItem = $from.node(-1);
      const bulletList = $from.node(-2);
      if (
        listItem.type.name !== "listItem" ||
        bulletList.type.name !== "bulletList" ||
        $from.index(-1) !== 0 ||
        range.from !== $from.start()
      ) {
        return null;
      }
      const { taskList, taskItem } = state.schema.nodes;
      if (!taskList || !taskItem) return null;

      const tr = state.tr.delete(range.from, range.to);
      const itemPos = tr.mapping.map($from.before(-1));
      const listPos = tr.mapping.map($from.before(-2));
      const updatedItem = tr.doc.nodeAt(itemPos);
      const updatedList = tr.doc.nodeAt(listPos);
      if (!updatedItem || !updatedList) return null;
      if (!taskItem.validContent(updatedItem.content)) return null;

      const checked = (match[1] ?? "").toLowerCase() === "x";
      const task = taskList.create(
        null,
        taskItem.create({ checked }, updatedItem.content),
      );
      const index = $from.index(-2);
      const before: ProseMirrorNode[] = [];
      const after: ProseMirrorNode[] = [];
      updatedList.forEach((child, _offset, i) => {
        if (i < index) before.push(child);
        if (i > index) after.push(child);
      });
      const replacement = [
        ...(before.length
          ? [bulletList.type.create(bulletList.attrs, before)]
          : []),
        task,
        ...(after.length
          ? [bulletList.type.create(bulletList.attrs, after)]
          : []),
      ];
      tr.replaceWith(listPos, listPos + updatedList.nodeSize, replacement);

      // Caret at the start of the new task item's text.
      const offsetBefore = before.length ? replacement[0].nodeSize : 0;
      const caret = listPos + offsetBefore + 3;
      tr.setSelection(TextSelection.near(tr.doc.resolve(caret)));
      return undefined;
    },
  });
}

/**
 * Build the full TipTap extension list for the markdown editor.
 *
 * Call this once during editor initialization and pass the result
 * to the TipTap Editor constructor as `extensions`.
 */
export function buildEditorExtensions(ctx: EditorExtensionContext): any[] {
  const { state, scheduleTocPaneSelectionRefresh } = ctx;

  const rawExtensions = [
    // Slot 1: LinkedContent, Mermaid, OFK, TocBlock, IndentedImage,
    //          SpaceFriendlyImage, GitHubAlerts — must precede Highlight/StarterKit
    ...buildSegment(EXTENSIONS_BEFORE_HIGHLIGHT, ctx),
    Highlight.extend({
      // Replace the default ==text== tokenizer with one that matches <mark> HTML
      // instead. This is what makes <mark> a marked.js inline token in its own
      // right (recursively tokenizing its inner content via h.inlineTokens), so
      // that markdown syntax nested inside <mark>...</mark> (e.g. **bold**) is
      // parsed as markdown instead of falling through to @tiptap/markdown's
      // generic raw-HTML-tag-pairing path, which treats the tag's inner content
      // as opaque raw text and renders it literally.
      markdownTokenizer: {
        name: "highlight",
        level: "inline" as const,
        start: (src: string) => src.match(/<mark(?:\s[^>]*)?>/i)?.index ?? -1,
        tokenize(src: string, _tokens: any, h: any) {
          const rule = /^<mark(?:\s[^>]*)?>([\s\S]*?)<\/mark>/i;
          const match = rule.exec(src);
          if (!match) return undefined;
          return {
            type: "highlight",
            raw: match[0],
            tokens: h.inlineTokens(match[1]),
          };
        },
      },
      // Typing ==text== highlights (saved as <mark>). Paste rules stay off so
      // pasted text containing `==` is never rewritten.
      addInputRules() {
        return [
          markInputRule({ find: HIGHLIGHT_INPUT_REGEX, type: this.type }),
        ];
      },
      addPasteRules() {
        return [];
      },
      renderMarkdown(node: any, h: any) {
        return `<mark>${h.renderChildren(node)}</mark>`;
      },
    }).configure({
      HTMLAttributes: {
        class: "highlight",
      },
    }),
    // No Typography extension: it rewrote quotes, `--`, `->`, `(c)` and `1/2`
    // in the saved Markdown.
    Placeholder.configure({
      placeholder: editorPlaceholderText,
      emptyEditorClass: "is-editor-empty",
      emptyNodeClass: emptyPlaceholderClass,
      showOnlyCurrent: true,
    }),
    CharacterCount,
    // Slot 2: GenericHTMLInline, GenericHTMLBlock, HtmlCommentInline, HtmlCommentBlock, BlockHandle
    ...buildSegment(EXTENSIONS_BEFORE_DRAGHANDLE, ctx),
    // Slot 3: CustomTextStyle, TextColorMark — must come after the block handle, before StarterKit
    ...buildSegment(EXTENSIONS_BEFORE_STARTERKIT, ctx),
    StarterKit.extend({
      // Underline has no GFM syntax: save it as `<u>…</u>` (which GitHub
      // renders and which parses back through the mark's `<u>` parse rule).
      // The old `++text++` is still read (underlineLegacySyntax.ts). Hard breaks keep the marker they
      // were written with (spec 135, hardBreakMarkdown.ts).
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
            : extension.name === "hardBreak"
              ? withHardBreakMarker(extension)
              : extension,
        );
      },
    }).configure({
      heading: {
        levels: [1, 2, 3, 4, 5, 6],
      },
      paragraph: true,
      codeBlock: false, // Disable default CodeBlock, using CodeBlockWithUi instead
      // horizontalRule stays enabled: without it `---` / `***` were silently
      // dropped on save, the Horizontal Rule slash command threw, and
      // presentation mode (which splits slides on horizontalRule) never split.
      // ListKit is registered separately to support task lists; disable StarterKit's list
      // extensions to avoid duplicate names (which can break markdown parsing, e.g. `1)` lists).
      bulletList: false,
      orderedList: false,
      listItem: false,
      taskList: false,
      taskItem: false,
      listKeymap: false,
      // Disable StarterKit's Link - we configure our own with shouldAutoLink validation
      link: false,
      // Disable StarterKit's Code - replaced below so inline code may coexist
      // with a link mark (`[`pip` config`](url)` is valid GFM).
      code: false,
      // Disable StarterKit's GapCursor - added explicitly below so we control its position
      gapcursor: false,
      // In Tiptap v3, 'history' was renamed to 'undoRedo'
      undoRedo: {
        depth: 50,
      },
    } as any),
    // Slot 4: CodeBlockWithUi — after StarterKit (which disables codeBlock), before Markdown
    ...buildSegment(EXTENSIONS_BEFORE_MARKDOWN, ctx),
    Markdown.configure({
      indentation: { style: "space", size: getListIndentSize() },
      // Pass a fresh isolated Marked instance to prevent marked@17 inline token
      // corruption. When the taskList block tokenizer (from @tiptap/extension-list)
      // calls lexer.inlineTokens() internally, it corrupts the global marked singleton's
      // inline tokenizer state. All subsequent tokens (tables, blockquotes, bullet lists)
      // end up with empty tokens:[]. Using a fresh instance scopes the tokenizer
      // registration and lexer state to this instance, preventing cross-contamination.
      // The Marked class instance satisfies all properties actually used by MarkdownManager
      // (setOptions, use, lexer, Lexer) but TypeScript doesn't see it as typeof marked
      // because marked is typed as a function+namespace, not a class instance.
      marked: (() => {
        const m = new Marked();
        // Patch m.Lexer so createLexer() (calls `new this.markedInstance.Lexer()` with no
        // options) uses the instance's own defaults instead of the global marked defaults.
        // Without this, extensions registered via markdownTokenizer (which calls m.use() and
        // updates m.defaults) are never visible to the Lexer — wikilinks don't parse anywhere.
        const OrigLexer = m.Lexer;

        m.Lexer = class extends (OrigLexer as any) {
          constructor(options?: object) {
            super(options ?? m.defaults);
          }
          lex(src: string) {
            const tokens = super.lex(src);
            return normalizeBlankLineGreedyTokens(tokens as MarkedToken[]);
          }
        } as typeof m.Lexer;
        registerMarkedInstance(m);
        return m;
      })() as unknown as typeof markedInstance,
      markedOptions: {
        gfm: true, // GitHub Flavored Markdown for tables, task lists
        // Single newlines render as <br> by default; the
        // markdown.collapseSoftLineBreaks setting can flip this off so
        // paragraphs flow instead of breaking at the original line —
        // see softLineBreaks.ts.
        breaks: getMarkedBreaksOption(),
      },
    }),
    // Custom Table extension that handles <br> correctly and
    // teaches ProseMirror's DOMParser to look inside <thead>/<tbody>/<tfoot>
    // for content rows (browsers auto-insert <tbody> during DOM parsing,
    // which would otherwise cause literal "<tbody>" text in cells).
    // Table registration: we extend the base Table node for custom
    // markdown serialization and HTML parsing.
    Table.extend({
      renderMarkdown(node, h) {
        if (node.attrs?.displayMode === "panels") {
          const body = renderTableToMarkdownWithBreaks(
            injectPanelIcons(node),
            h,
          );
          return `::: panels\n${body.trim()}\n:::`;
        }
        return renderTableToMarkdownWithBreaks(node, h);
      },
      parseMarkdown(token, h: MarkdownParseHelpers) {
        const tableToken = token as TableMarkdownToken;
        const rows: any[] = [];
        const alignments = Array.isArray(tableToken.align)
          ? tableToken.align
          : [];

        if (tableToken.header) {
          const headerCells: any[] = [];
          tableToken.header.forEach((cell, index) => {
            const align = normalizeTableCellAlign(
              alignments[index] ?? cell.align,
            );
            headerCells.push(
              h.createNode(
                "tableHeader",
                align ? { align } : undefined,
                buildTableCellBlocks(
                  h.parseInline(cell.tokens),
                  (cell as { text?: string }).text,
                ),
              ),
            );
          });
          rows.push(h.createNode("tableRow", undefined, headerCells));
        }

        if (tableToken.rows) {
          tableToken.rows.forEach((row) => {
            const bodyCells: any[] = [];
            row.forEach((cell, index) => {
              const align = normalizeTableCellAlign(
                alignments[index] ?? cell.align,
              );
              bodyCells.push(
                h.createNode(
                  "tableCell",
                  align ? { align } : undefined,
                  buildTableCellBlocks(
                    h.parseInline(cell.tokens),
                    (cell as { text?: string }).text,
                  ),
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
      addAttributes() {
        return {
          dataContentWidth: {
            default: null,
            parseHTML: (_el) => null,
            renderHTML: () => null,
          },
          displayMode: {
            default: "table",
            parseHTML: (el: HTMLElement) =>
              el.getAttribute("data-display-mode") === "panels"
                ? "panels"
                : "table",
            renderHTML: (attributes: { displayMode?: string }) =>
              attributes.displayMode === "panels"
                ? { "data-display-mode": "panels" }
                : {},
          },
        };
      },
    }).configure({
      resizable: true,
      HTMLAttributes: {
        class: "markdown-table",
      },
    }),
    // Use TableKit only for row registration.
    // We disable its 'table', 'tableCell', and 'tableHeader' nodes to avoid
    // duplicate registration (tableCell/tableHeader are extended below to
    // add the shared panelIcon/bgColor attributes).
    TableKit.configure({
      table: false,
      tableCell: false,
      tableHeader: false,
    }),
    TableCell.extend({
      content: "block+",
      addAttributes: tableCellAttributes,
    }),
    TableHeader.extend({
      content: "block+",
      addAttributes: tableCellAttributes,
    }),
    // Upstream `- ` / `* ` / `+ ` rules, plus `[ ] ` at the start of a bullet
    // item converting it to a task item (so `- [ ] ` still makes a task).
    BulletList.extend({
      addInputRules() {
        return [...(this.parent?.() ?? []), bulletItemToTaskItemInputRule()];
      },
    }),
    ListKit.configure({
      bulletList: false,
      orderedList: false,
      listItem: false, // Replaced below to allow a heading as the item's leading block
      taskList: false, // Registered separately below with custom HTMLAttributes
      taskItem: false, // Replaced by TaskItemClipboardFix below
    }),
    listItemWithHeading(),
    // `@tiptap/extension-code` sets `excludes: "_"` — the code mark may not
    // coexist with ANY other mark. Markdown is more permissive than that:
    // `` [`pip` config](url) `` and ``**`npm test`**`` are both ordinary GFM and
    // appear throughout real documentation. Under the upstream default, parsing
    // either one yields a text node marked {link, code} / {bold, code}, which
    // ProseMirror rejects with "Invalid collection of marks for node text" —
    // tearing down the webview on paste and corrupting the document on open.
    //
    // Empty `excludes` lets the code mark combine freely, so no mark set the
    // markdown parser can produce is unrepresentable. All combinations
    // round-trip byte-for-byte; see codeMarkCombinations.test.ts.
    Code.extend({
      excludes: "",
    }),
    TaskList.configure({
      HTMLAttributes: {
        class: "task-list",
      },
    }),
    // Slot 5: TaskItemClipboardFix, OrderedListMarkdownFix, BlankLinePlaceholder,
    //          TabIndentation, ImageBoundaryNav — after TaskList, before Link
    ...buildSegment(EXTENSIONS_BEFORE_LINK, ctx),
    Link.configure({
      openOnClick: false,
      HTMLAttributes: {
        class: "markdown-link",
      },
      shouldAutoLink,
    }).extend({
      // Override inclusive: the default returns `this.options.autolink` (true),
      // which makes the mark extend when typing at the boundary (BUG-B4).
      // Setting to false ensures typed characters after a link don't get absorbed.
      inclusive() {
        return false;
      },
      // A link that came from an unsupported `![alt](path)` remembers the
      // image syntax, so saving writes it back unchanged instead of
      // rewriting the user's Markdown to `[alt](path)`.
      addAttributes() {
        return {
          ...this.parent?.(),
          linkStyle: {
            default: null,
            parseHTML: () => null,
            renderHTML: () => ({}),
          },
        };
      },
      // Override parseMarkdown: local links to a note file (.md/.markdown/...)
      // become a `markdownFileLink` atom node instead of a plain Link-marked
      // text run, so their displayed label live-resolves to the target's H1
      // (see MarkdownFileLinkNode.ts) instead of staying as literal bracket
      // text. Every other link (http(s), mailto, non-note files, ...) falls
      // through to the exact default behavior from `@tiptap/extension-link`.
      parseMarkdown: parseLinkMarkdownToken,
      // Override renderMarkdown to preserve angle brackets during serialization.
      // CommonMark spec: URLs with spaces must be wrapped in angle brackets <url>.
      // This ensures links with spaces round-trip correctly: [text](<./my file.md>)
      renderMarkdown(node: any, h: any) {
        const href = node.attrs?.href || "";
        const title =
          typeof node.attrs?.title === "string" ? node.attrs.title : "";
        const text = h.renderChildren(node);
        if (node.attrs?.linkStyle === "image") {
          return renderMarkdownImageLink(text, href, title);
        }
        return renderMarkdownLink(text, href, title);
      },
    }),
    // Slot 6: CustomImage, ImageUploadPlugin — after Link, before BubbleMenu
    ...buildSegment(EXTENSIONS_BEFORE_BUBBLEMENU, ctx),
    BubbleMenuExtension.configure({
      element: state.ui.floatingFormattingBar as HTMLElement,
      shouldShow: ({ editor: currentEditor }) => {
        // Respect configuration toggle
        if (!state.showSelectionToolbar) return false;
        // Suppress during initial editor creation to prevent flash
        if (!state.editorFullyInitialized) return false;
        if (selectionBarMode(currentEditor) === null) return false;
        return currentEditor.isEditable;
      },
      options: {
        placement: "top",
        offset: 8,
        shift: { padding: 8 },
      },
      updateDelay: 100,
    }),
    TableOfContents.configure({
      anchorTypes: ["heading"],
      scrollParent: () => window,
      onUpdate: (anchors: TableOfContentData) => {
        if (!state.ui.tocPaneController) return;

        const normalizedAnchors: TocPaneAnchor[] = anchors.map((anchor) => ({
          id: anchor.id,
          textContent: stripObsidianComments(anchor.textContent).trim(),
          level: anchor.originalLevel || anchor.level,
          itemIndex: anchor.itemIndex,
          pos: anchor.pos,
          isActive: anchor.isActive,
        }));

        state.ui.tocAnchors = normalizedAnchors;
        scheduleTocPaneSelectionRefresh();
      },
    }),
    // Slot 7: FindAndReplace, CommandRegistry, AiExplain,
    //          SpellCheck — after TableOfContents, before Gapcursor
    ...buildSegment(EXTENSIONS_BEFORE_GAPCURSOR, ctx),
    Gapcursor,
    // Slot 8: WikilinkNode, WikilinkSuggestion, HashtagDecoration, BlockGapIndicator
    ...buildSegment(EXTENSIONS_AFTER_GAPCURSOR, ctx),
    PresentationModeExtension,
    PageViewExtension,
    // Front matter support with collapsible details panel
  ];

  return rawExtensions.map(normalizeExtensionPluginList);
}
