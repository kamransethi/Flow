/**
 * Obsidian review comments (`%% Author: text %%`) for the Flow editor
 * (spec 203). The raw source is the node content, so save fidelity keeps the
 * exact text (ADR 0005, spec 135). Two nodes mirror htmlComment.ts:
 *  - ObsidianCommentInline: comments inside paragraphs, headings, etc.
 *  - ObsidianCommentBlock: standalone comment lines and `%%` blocks.
 */

import { InputRule, Node, type JSONContent } from "@tiptap/core";
import type { NodeViewRendererProps } from "@tiptap/core";
import { parseObsidianComments } from "../../shared/reviewComments";
import { runEditorCommand } from "../core/editorCommands";
import { createIcon } from "../core/uiDomButtons";
import type { TipTapPlugin } from "../core/tipTapPlugin";

function isExactDelimiterAt(text: string, pos: number): boolean {
  if (text[pos] !== "%" || text[pos + 1] !== "%") return false;
  if (pos > 0 && text[pos - 1] === "%") return false;
  return text[pos + 2] !== "%";
}

function findClosingDelimiter(line: string, from: number): number {
  let scan = from;
  while (scan < line.length) {
    const p = line.indexOf("%", scan);
    if (p === -1 || p >= line.length) return -1;
    let run = 0;
    while (line[p + run] === "%") run++;
    if (run === 2 && isExactDelimiterAt(line, p)) return p;
    scan = p + run;
  }
  return -1;
}

function inlineTokenizerStart(src: string): number {
  const m = /(?<!%)%%(?!%)/.exec(src);
  return m ? m.index : -1;
}

function tokenizeInlineComment(
  src: string,
): { type: "obsidianComment"; raw: string; text: string } | undefined {
  if (!isExactDelimiterAt(src, 0)) return undefined;
  const nl = src.indexOf("\n");
  const line = nl === -1 ? src : src.slice(0, nl);
  const close = findClosingDelimiter(line, 2);
  if (close === -1) return undefined;
  const raw = line.slice(0, close + 2);
  return { type: "obsidianComment", raw, text: raw };
}

const BLOCK_DELIM_LINE = /^%%[ \t]*\r?$/;

function standaloneInlineComment(lineRaw: string): string | null {
  const line = lineRaw.endsWith("\r") ? lineRaw.slice(0, -1) : lineRaw;
  const trimmed = line.trim();
  if (!trimmed.startsWith("%%") || !isExactDelimiterAt(trimmed, 0)) {
    return null;
  }
  const close = findClosingDelimiter(trimmed, 2);
  if (close === -1) return null;
  if (close + 2 !== trimmed.length) return null;
  // Keep the exact source line (indentation and trailing spaces included) so
  // marked advances by the same characters and the save path stays byte-exact.
  return line;
}

function blockTokenizerStart(src: string): number {
  let offset = 0;
  for (const line of src.split("\n")) {
    if (BLOCK_DELIM_LINE.test(line) || standaloneInlineComment(line)) {
      return offset;
    }
    offset += line.length + 1;
  }
  return -1;
}

function tokenizeBlockComment(
  src: string,
): { type: "obsidianCommentBlock"; raw: string; text: string } | undefined {
  const lines = src.split("\n");
  const first = lines[0] ?? "";
  if (BLOCK_DELIM_LINE.test(first)) {
    // Find the closing `%%` line at column 0.
    let endLine = -1;
    for (let i = 1; i < lines.length; i++) {
      if (BLOCK_DELIM_LINE.test(lines[i])) {
        endLine = i;
        break;
      }
    }
    if (endLine === -1) return undefined;
    const raw = lines.slice(0, endLine + 1).join("\n");
    const exact = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    return { type: "obsidianCommentBlock", raw: exact, text: exact };
  }
  const standalone = standaloneInlineComment(first);
  if (!standalone) return undefined;
  return { type: "obsidianCommentBlock", raw: standalone, text: standalone };
}

interface CommentNodeView {
  dom: HTMLElement;
  contentDOM: HTMLElement;
  update(node: { textContent: string }): boolean;
  stopEvent?(event: Event): boolean;
  ignoreMutation?(): boolean;
}

/**
 * The complete inline comment ending at the end of `text`: `%%...%%` with
 * exact delimiters, a non-empty single-line body and no inner delimiter.
 */
function findTypedInlineComment(
  text: string,
): { index: number; text: string } | null {
  if (!text.endsWith("%%")) return null;
  const closeStart = text.length - 2;
  if (closeStart < 3 || text[closeStart - 1] === "%") return null;
  for (let open = closeStart - 3; open >= 0; open--) {
    if (text[open] !== "%" || text[open + 1] !== "%") continue;
    if (text[open + 2] === "%") continue;
    const body = text.slice(open + 2, closeStart);
    if (!body || /[\r\n]/.test(body) || body.includes("%%")) continue;
    return { index: open, text: text.slice(open) };
  }
  return null;
}

function authorInitials(author: string): string {
  const words = author.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  return (
    words.length === 1 ? words[0].slice(0, 2) : `${words[0][0]}${words[1][0]}`
  ).toUpperCase();
}

function createCommentNodeView(
  editor: NonNullable<NodeViewRendererProps["editor"]>,
  props: NodeViewRendererProps,
  kind: "inline" | "block",
): CommentNodeView {
  const dom = document.createElement(kind === "inline" ? "span" : "div");
  dom.className = `obsidian-comment-node obsidian-comment-${kind}`;
  dom.setAttribute("data-obsidian-comment", kind);
  dom.setAttribute("role", "button");
  dom.tabIndex = 0;

  const iconEl = document.createElement("span");
  iconEl.className = "obsidian-comment-icon";
  iconEl.setAttribute("aria-hidden", "true");
  iconEl.append(createIcon("comment-discussion", 14));
  const avatarEl = document.createElement("span");
  avatarEl.className = "obsidian-comment-avatar";
  avatarEl.setAttribute("aria-hidden", "true");
  const authorEl = document.createElement("span");
  authorEl.className = "obsidian-comment-author";
  const textEl = document.createElement("span");
  textEl.className = "obsidian-comment-text";
  const rawEl = document.createElement("span");
  rawEl.className = "obsidian-comment-raw";
  rawEl.hidden = true;

  if (kind === "inline") {
    dom.append(iconEl, authorEl, textEl, rawEl);
  } else {
    // The outer element is the top-level block Page view paints as a page
    // segment; the inner card owns the highlight, border and padding so the
    // page segment padding keeps it inside the page lines (spec 257).
    const cardEl = document.createElement("div");
    cardEl.className = "obsidian-comment-card";
    const headerEl = document.createElement("span");
    headerEl.className = "obsidian-comment-header";
    headerEl.append(iconEl, avatarEl, authorEl);
    cardEl.append(headerEl, textEl, rawEl);
    dom.append(cardEl);
  }

  const openEdit = (): void => {
    const pos = props.getPos();
    if (typeof pos !== "number") return;
    editor.chain().focus().setNodeSelection(pos).run();
    runEditorCommand("reviewComment.edit", editor);
  };

  const render = (raw: string): void => {
    const parsed = parseObsidianComments(raw)[0];
    const author = parsed?.author ?? null;
    const text =
      (parsed?.text ?? parsed?.body ?? raw.replace(/^%%|%%$/g, "")).trim() ||
      "Comment";
    authorEl.textContent = author ?? "";
    authorEl.hidden = !author;
    textEl.textContent = text;
    if (kind === "block") {
      avatarEl.textContent = author ? authorInitials(author) : "";
      avatarEl.hidden = !author;
    }
    const label = author ? `${author}: ${text}` : text;
    dom.setAttribute("aria-label", label);
    dom.title = label;
  };

  render(props.node.textContent);

  dom.addEventListener("mousedown", (e) => {
    if (e.target instanceof HTMLInputElement) return;
    e.preventDefault();
    openEdit();
  });
  dom.addEventListener("keydown", (e) => {
    const key = (e as KeyboardEvent).key;
    if (key === "Enter" || key === " ") {
      e.preventDefault();
      e.stopPropagation();
      openEdit();
    }
  });

  return {
    dom,
    contentDOM: rawEl,
    update(node) {
      render(node.textContent);
      return true;
    },
    stopEvent(event) {
      return event.type === "mousedown" || event.type === "keydown";
    },
    ignoreMutation() {
      return true;
    },
  };
}

export const ObsidianCommentInline = Node.create({
  name: "obsidianCommentInline",
  group: "inline",
  inline: true,
  content: "text*",
  marks: "",
  code: true,
  selectable: true,
  priority: 10,

  markdownTokenName: "obsidianComment",

  markdownTokenizer: {
    name: "obsidianComment",
    level: "inline",
    start: inlineTokenizerStart,
    tokenize: tokenizeInlineComment,
  },

  parseHTML() {
    return [{ tag: 'span[data-obsidian-comment="inline"]' }];
  },

  renderHTML() {
    return [
      "span",
      {
        class: "obsidian-comment-node obsidian-comment-inline",
        "data-obsidian-comment": "inline",
      },
      0,
    ];
  },

  addNodeView() {
    return (props: NodeViewRendererProps) =>
      createCommentNodeView(this.editor, props, "inline");
  },

  // Typing the closing %% of `%% ... %%` makes the comment a compact pill in
  // the same edit. The node's raw content is the exact typed text; TipTap's
  // rule runner skips code blocks and inline code, and the handler rejects
  // frontmatter and non-textblocks (spec 257).
  addInputRules() {
    return [
      new InputRule({
        find: findTypedInlineComment,
        handler: ({ state, range, match }) => {
          const $start = state.doc.resolve(range.from);
          if (
            !$start.parent.inlineContent ||
            $start.parent.type.spec.code ||
            $start.parent.type.name === "frontmatter" ||
            $start.parent.type.name === "yaml"
          ) {
            return null;
          }
          const prev = $start.nodeBefore;
          if (prev?.isText && prev.text?.endsWith("%")) return null;
          // Adjacent pills need a separator in the saved Markdown, otherwise
          // `%%%%` reads as one comment on reload (spec 257 review).
          const beforePill = prev?.type.name === "obsidianCommentInline";
          const afterPill =
            state.doc.resolve(range.to).nodeAfter?.type.name ===
            "obsidianCommentInline";
          const raw = match[0];
          const { tr } = state;
          if (beforePill) tr.insertText(" ", range.from);
          const from = beforePill ? range.from + 1 : range.from;
          const to = beforePill ? range.to + 1 : range.to;
          const node = this.type.create(null, state.schema.text(raw));
          tr.replaceRangeWith(from, to, node);
          if (afterPill) tr.insertText(" ", from + node.nodeSize);
          return undefined;
        },
      }),
    ];
  },

  parseMarkdown(token: { raw?: string; text?: string }) {
    const raw = token.raw || token.text || "";
    if (!raw.startsWith("%%")) return [];
    return {
      type: "obsidianCommentInline" as const,
      content: [{ type: "text", text: raw }],
    };
  },

  renderMarkdown(node: JSONContent) {
    const text = (node.content ?? [])
      .map((c) => (typeof c.text === "string" ? c.text : ""))
      .join("");
    return text || "%% %%";
  },
});

export const ObsidianCommentBlock = Node.create({
  name: "obsidianCommentBlock",
  group: "block",
  content: "text*",
  marks: "",
  code: true,
  selectable: true,
  priority: 10,

  markdownTokenName: "obsidianCommentBlock",

  markdownTokenizer: {
    name: "obsidianCommentBlock",
    level: "block",
    start: blockTokenizerStart,
    tokenize: tokenizeBlockComment,
  },

  parseHTML() {
    return [{ tag: 'div[data-obsidian-comment="block"]' }];
  },

  renderHTML() {
    return [
      "div",
      {
        class: "obsidian-comment-node obsidian-comment-block",
        "data-obsidian-comment": "block",
      },
      0,
    ];
  },

  addNodeView() {
    return (props: NodeViewRendererProps) =>
      createCommentNodeView(this.editor, props, "block");
  },

  parseMarkdown(token: { raw?: string; text?: string }) {
    const raw = (token.raw || token.text || "").replace(/\r?\n$/, "");
    if (!raw.trim().startsWith("%%")) return [];
    return {
      type: "obsidianCommentBlock" as const,
      content: [{ type: "text", text: raw }],
    };
  },

  renderMarkdown(node: JSONContent) {
    const text = (node.content ?? [])
      .map((c) => (typeof c.text === "string" ? c.text : ""))
      .join("");
    return text || "%% %%";
  },
});

export const plugin: TipTapPlugin = {
  name: "obsidianComment",
  build(_ctx) {
    return [ObsidianCommentInline, ObsidianCommentBlock];
  },
};
