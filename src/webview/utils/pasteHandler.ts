/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * Paste Handler - Smart paste for markdown editor
 *
 * - HTML → Markdown: Uses turndown.js to convert rich HTML to markdown
 * - Markdown → HTML: Uses markdown-it to parse markdown for TipTap insertion
 *
 */

import TurndownService from "turndown";
import { gfm } from "turndown-plugin-gfm";
import MarkdownIt from "markdown-it";
// @ts-expect-error - markdown-it-mark does not have types available
import markdownItMark from "markdown-it-mark";
import type { Content, InsertContentOptions, JSONContent } from "@tiptap/core";
import { Fragment, Node as PMNode, Slice } from "@tiptap/pm/model";
import type { Schema } from "@tiptap/pm/model";
import { withEditableHtmlTables } from "./rawHtmlTables";
import { githubSlug } from "../../shared/headingUtils";
import { rewriteOutsideCode } from "../../shared/markdownCode";

// Create and configure turndown instance with GFM support for tables, task lists, etc.
const turndown = new TurndownService({
  headingStyle: "atx",
  codeBlockStyle: "fenced",
  bulletListMarker: "-",
  emDelimiter: "*",
  strongDelimiter: "**",
  hr: "---",
}).use(gfm);

// Highlight (mark elements) — not in standard GFM. Emit the editor's own
// highlight syntax, `<mark>…</mark>` (editorExtensions.ts Highlight
// renderMarkdown / markdownTokenizer); `==text==` is not parsed by the editor,
// so pasted highlights used to show their equals signs as text.
turndown.addRule("highlight", {
  filter: ["mark"],
  replacement: (content) => `<mark>${content}</mark>`,
});

// Add rule for preserving code blocks better
turndown.addRule("fencedCodeBlock", {
  filter: (node: HTMLElement) =>
    node.nodeName === "PRE" && node.querySelector("code") !== null,
  replacement: (_content: string, node: HTMLElement) => {
    const codeElement = node.querySelector("code");
    const code = codeElement?.textContent || "";
    // Try to detect language from class
    const langClass = codeElement?.className.match(/language-(\w+)/);
    const lang = langClass ? langClass[1] : "";
    return `\n\`\`\`${lang}\n${code}\n\`\`\`\n`;
  },
});

// Keep certain elements as-is (don't convert)
turndown.keep(["sup", "sub", "u"]);

// Remove elements that shouldn't be in markdown
turndown.remove(["script", "style", "noscript", "iframe", "object", "embed"]);

// Handle TipTap task list format: <li data-type="taskItem" data-checked="true/false">
// Wraps content in <label>/<div> which standard GFM rule doesn't handle.
turndown.addRule("tiptapTaskItem", {
  filter: (node: HTMLElement) =>
    node.nodeName === "LI" && node.getAttribute("data-type") === "taskItem",
  replacement: (_content: string, node: HTMLElement) => {
    const checked = node.getAttribute("data-checked") === "true";
    const checkbox = checked ? "[x]" : "[ ]";

    // Extract inner text from the <div> wrapper (TipTap's content container)
    const contentDiv = node.querySelector("div");
    const rawText = contentDiv
      ? (contentDiv.textContent ?? "")
      : (node.textContent ?? "");
    // Use turndown to convert the div's innerHTML to markdown (handles bold etc.)
    let itemText = rawText.trim();
    if (contentDiv && contentDiv.innerHTML) {
      try {
        itemText = turndown.turndown(contentDiv.innerHTML).trim();
      } catch {
        itemText = rawText.trim();
      }
    }

    return `- ${checkbox} ${itemText}\n`;
  },
});

// ── Nested-table extraction ────────────────────────────────────────────────
//
// Nested-table extraction algorithm
// bulk-download tool (Python/BeautifulSoup).
//
// GFM pipe tables cannot contain nested tables — a <table> inside a <td> is
// illegal in Markdown. This transformer lifts every nested table out of its
// cell, replaces it with a cross-reference link, and appends the extracted
// table preceded by a heading directly after the outermost table that
// contained it.  Multiple nested tables within the same outer table are
// chained in document order.
//
// Two-pass design (same reason as the Python original): every nested table's
// container and nesting depth must be snapshotted BEFORE any mutation begins,
// because moving a table changes its own ancestor chain — depth computed
// mid-mutation would be wrong for tables processed later in the loop.
//
// Naming strategy:
//   • Unnamed ("Table N") — "### Table N" auto-slugs to "#table-n"; link uses
//     that slug directly (no explicit id needed).
//   • Named (AI / heuristic) — heading text is "Name (Table N)", which has a
//     deterministic GFM slug we compute with gfmAnchor(); both link and heading
//     use that slug so the cross-reference always resolves.

function _tableNestingDepth(table: Element): number {
  let depth = 0;
  let current: Element = table;
  while (true) {
    const cell = current.parentElement?.closest("td, th");
    if (!cell) return depth;
    const outer = cell.parentElement?.closest("table");
    if (!outer) return depth;
    depth++;
    current = outer;
  }
}

/**
 * Compute the GFM heading anchor slug for arbitrary text.
 * GitHub-exact (see `githubSlug`), so the link matches the rendered anchor.
 */
export function gfmAnchor(text: string): string {
  return githubSlug(text);
}

/**
 * Client-side heuristic table name — mirrors heuristic_name() in table_namer.py.
 *
 * Returns "<th1> / <th2> / ..." for a full <th> header row, the first
 * non-empty cell text for a <td>-only row, or null when the table is empty.
 * Truncated at 60 chars.
 */
export function heuristicTableName(table: Element): string | null {
  const firstRow = table.querySelector("tr");
  if (!firstRow) return null;

  const cells = Array.from(firstRow.querySelectorAll("td, th"));
  if (cells.length === 0) return null;

  const isHeaderRow = cells.every((c) => c.tagName === "TH");
  const texts = cells
    .map((c) => c.textContent?.replace(/\s+/g, " ").trim() ?? "")
    .filter(Boolean);
  if (texts.length === 0) return null;

  const name = isHeaderRow ? texts.join(" / ") : texts[0];
  return name.slice(0, 60) || null;
}

/**
 * Mutates `root` in-place: lifts nested tables out of their cells and appends
 * them as standalone sections with heading + cross-reference link.
 *
 * @param names  Optional pre-resolved names for each nested table in document
 *               order. A null / undefined entry falls back to the heuristic,
 *               then to the plain "Table N" label.
 * @returns `true` if at least one nested table was found and extracted.
 */
export function extractNestedTables(
  root: Element,
  names?: Array<string | null>,
): boolean {
  // Pass 1 — snapshot context before any DOM mutation.
  const planned: Array<{
    table: Element;
    outerTable: Element;
    depth: number;
  }> = [];

  for (const table of Array.from(root.querySelectorAll("table"))) {
    const cell = table.parentElement?.closest("td, th");
    if (!cell) continue;
    const outerTable = cell.parentElement?.closest("table");
    if (!outerTable) continue;
    planned.push({
      table,
      outerTable,
      depth: _tableNestingDepth(table),
    });
  }

  if (planned.length === 0) return false;

  // Pass 2 — extract each nested table in document order.
  const lastInsertedAfter = new Map<Element, Element>();

  planned.forEach(({ table, outerTable, depth }, index) => {
    const n = index + 1;
    const headingTag = `h${Math.min(3 + (depth - 1), 6)}` as
      "h3" | "h4" | "h5" | "h6";

    // Resolve a display name: caller-supplied name (from AI/heuristic via host)
    // or plain "Table N" when names are not provided.
    const resolvedName: string | null = names?.[index] ?? null;

    let anchor: string;
    let headingText: string;
    let linkText: string;

    if (resolvedName) {
      // Include the table number in the heading so the GFM slug is unique
      // and readers can still locate "Table N" in the link.
      headingText = `${resolvedName} (Table ${n})`;
      anchor = gfmAnchor(headingText); // deterministic, matches the heading slug
      linkText = headingText;
    } else {
      // "Table N" → GFM slug "#table-n" — reliable in every renderer.
      headingText = `Table ${n}`;
      anchor = `table-${n}`;
      linkText = headingText;
    }

    // Replace the nested table in its original cell with a link.
    const link = document.createElement("a");
    link.href = `#${anchor}`;
    link.textContent = linkText;
    table.replaceWith(link);

    // Build the heading that will precede the extracted table.
    const heading = document.createElement(headingTag);
    heading.textContent = headingText;

    // Insert: anchorPoint → heading → table
    const anchorPoint = lastInsertedAfter.get(outerTable) ?? outerTable;
    anchorPoint.insertAdjacentElement("afterend", table);
    table.insertAdjacentElement("beforebegin", heading);

    lastInsertedAfter.set(outerTable, table);
  });

  return true;
}

// ── Office HTML normalisation (Google Docs, Word) ──────────────────────────

/** Clipboard HTML from Google Docs or Word that needs normalising. */
const OFFICE_HTML_RE =
  /docs-internal-guid|mso-list\s*:\s*l\d|class=["']?MsoListParagraph/i;

/** Replace `el` with its children. */
function unwrapElement(el: Element): void {
  el.replaceWith(...Array.from(el.childNodes));
}

/**
 * Google Docs wraps the whole fragment in `<b style="font-weight:normal"
 * id="docs-internal-guid-…">` and expresses bold/italic as span styles.
 * Unwrap the wrapper (it otherwise becomes a stray `**…**`) and turn styled
 * spans into `<strong>`/`<em>`. `<b>`/`<strong>` with a normal weight are
 * never bold, wherever they come from.
 */
function normalizeGoogleDocsHtml(root: Element): void {
  const isGoogleDocs =
    root.querySelector('[id^="docs-internal-guid"]') !== null;

  if (isGoogleDocs) {
    for (const span of Array.from(root.querySelectorAll("span[style]"))) {
      const style = span.getAttribute("style") ?? "";
      const bold = /font-weight\s*:\s*(bold|[6-9]00)\b/i.test(style);
      const italic = /font-style\s*:\s*italic/i.test(style);
      if (!bold && !italic) continue;
      let inner: Element | null = null;
      for (const tag of [bold ? "strong" : "", italic ? "em" : ""]) {
        if (!tag) continue;
        const mark = document.createElement(tag);
        mark.append(...Array.from((inner ?? span).childNodes));
        (inner ?? span).appendChild(mark);
        inner = mark;
      }
    }
  }

  for (const el of Array.from(root.querySelectorAll("b, strong"))) {
    const style = el.getAttribute("style") ?? "";
    if (/font-weight\s*:\s*(normal|[1-4]00)\b/i.test(style)) unwrapElement(el);
  }
}

/** A Word list paragraph: `style="mso-list:l0 level1 lfo1"`. */
function isWordListParagraph(node: Node): node is Element {
  if (!(node instanceof Element) || node.tagName !== "P") return false;
  return /mso-list\s*:\s*l\d/i.test(node.getAttribute("style") ?? "");
}

const ORDERED_MARKER_RE = /^\(?(\d+|[a-z]|[ivxlcdm]+)[.)]$/i;
const TEXT_MARKER_RE =
  /^\s*(\(?(?:\d+|[a-z]|[ivxlcdm]+)[.)]|[·•o§▪\-–])[\s\u00a0]+/i;

/** Move a Word list paragraph's content into an `<li>`, dropping its marker. */
function wordParagraphToListItem(p: Element): {
  li: HTMLElement;
  ordered: boolean;
  level: number;
} {
  const levelMatch = (p.getAttribute("style") ?? "").match(/level(\d+)/i);
  const level = levelMatch ? Number(levelMatch[1]) : 1;

  let marker = "";
  const ignore = Array.from(p.querySelectorAll("span")).find((span) =>
    /mso-list\s*:\s*ignore/i.test(span.getAttribute("style") ?? ""),
  );
  if (ignore) {
    marker = (ignore.textContent ?? "").trim();
    ignore.remove();
  }

  const li = document.createElement("li");
  li.append(...Array.from(p.childNodes));

  // Drop leading comments, empty wrappers and whitespace.
  while (li.firstChild) {
    const first = li.firstChild;
    if (first.nodeType === Node.COMMENT_NODE) {
      first.remove();
    } else if (first instanceof Element && !(first.textContent ?? "").trim()) {
      if (first.querySelector("img")) break;
      first.remove();
    } else if (first.nodeType === Node.TEXT_NODE) {
      const text = first.textContent ?? "";
      if (!marker) {
        const match = text.match(TEXT_MARKER_RE);
        if (match) marker = match[1];
        first.textContent = match ? text.slice(match[0].length) : text;
      }
      first.textContent = (first.textContent ?? "").replace(/^[\s\u00a0]+/, "");
      if (first.textContent) break;
      first.remove();
    } else {
      break;
    }
  }

  return { li, ordered: ORDERED_MARKER_RE.test(marker), level };
}

/** Build nested `<ul>`/`<ol>` lists from consecutive Word list paragraphs. */
function buildWordLists(group: Element[]): DocumentFragment {
  const out = document.createDocumentFragment();
  const stack: Array<{ list: HTMLElement; level: number }> = [];

  for (const p of group) {
    const { li, ordered, level } = wordParagraphToListItem(p);
    const tag = ordered ? "OL" : "UL";

    while (stack.length > 0 && stack[stack.length - 1].level > level) {
      stack.pop();
    }
    let top = stack[stack.length - 1];
    if (top && top.level === level && top.list.tagName !== tag) {
      stack.pop();
      top = stack[stack.length - 1];
    }
    if (!top || top.level < level) {
      const list = document.createElement(tag.toLowerCase());
      if (top) {
        let parentItem = top.list.lastElementChild;
        if (!parentItem) {
          parentItem = document.createElement("li");
          top.list.appendChild(parentItem);
        }
        parentItem.appendChild(list);
      } else {
        out.appendChild(list);
      }
      top = { list, level };
      stack.push(top);
    }
    top.list.appendChild(li);
  }

  return out;
}

/** Turn Word's `mso-list` paragraphs into real lists, nested by `level`. */
function convertWordLists(root: Element): void {
  const handled = new Set<Element>();
  for (const first of Array.from(root.querySelectorAll("p"))) {
    if (handled.has(first) || !isWordListParagraph(first)) continue;

    const group: Element[] = [];
    let node: Node | null = first;
    while (node) {
      if (isWordListParagraph(node)) {
        group.push(node);
        handled.add(node);
      } else if (
        node.nodeType === Node.ELEMENT_NODE ||
        (node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim())
      ) {
        break;
      }
      node = node.nextSibling;
    }

    first.before(buildWordLists(group));
    for (const p of group) p.remove();
  }
}

/** Normalise Google Docs and Word clipboard HTML in place. */
function normalizeOfficeHtml(root: Element): void {
  normalizeGoogleDocsHtml(root);
  convertWordLists(root);
}

// ── VS Code code copy ───────────────────────────────────────────────────────

/** VS Code language ids that are prose, not code. */
const VSCODE_PROSE_MODES = new Set(["markdown", "plaintext", "mdx"]);

/** VS Code language ids whose code-block language name differs. */
const VSCODE_LANGUAGE_ALIASES: Record<string, string> = {
  typescriptreact: "tsx",
  javascriptreact: "jsx",
  shellscript: "bash",
  jsonc: "json",
};

/**
 * Code copied from a VS Code editor: the `vscode-editor-data` clipboard type
 * carries the language `mode`. Returns null for prose modes (Markdown, plain
 * text) and for single-line copies, which paste inline as before.
 */
export function getVscodeCodeBlock(
  clipboardData: DataTransfer | null,
): { language: string; code: string } | null {
  if (!clipboardData) return null;
  const raw = clipboardData.getData("vscode-editor-data");
  if (!raw) return null;

  let mode: unknown;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && "mode" in parsed) {
      mode = parsed.mode;
    }
  } catch {
    return null;
  }
  if (typeof mode !== "string" || !mode || VSCODE_PROSE_MODES.has(mode)) {
    return null;
  }

  const code = getPlainText(clipboardData)
    .replace(/\r\n?/g, "\n")
    .replace(/\n+$/, "");
  if (!code.includes("\n")) return null;

  return { language: VSCODE_LANGUAGE_ALIASES[mode] ?? mode, code };
}

// ── HTML → Markdown ─────────────────────────────────────────────────────────

export interface HtmlToMarkdownOptions {
  /**
   * When false, skip the nested-table extraction step entirely.
   * Defaults to true (extract is on by default).
   */
  extractNestedTables?: boolean;
  /**
   * Pre-resolved display names for each nested table, in document order.
   * A null entry falls back to the column-header heuristic, then "Table N".
   * When omitted the heuristic is used directly (no AI call).
   */
  tableNames?: Array<string | null>;
}

/**
 * Collect the outer HTML of every nested table (those inside another table's
 * cell) without mutating the DOM.  Used to build LLM prompt snippets.
 *
 * @param html - Raw HTML string (not yet parsed into DOM)
 * @returns Array of outerHTML strings, one per nested table, document order
 */
export function collectNestedTableSnippets(html: string): string[] {
  const root = document.createElement("div");
  root.innerHTML = html;
  const snippets: string[] = [];
  for (const table of Array.from(root.querySelectorAll("table"))) {
    const inCell = table.parentElement?.closest("td, th");
    if (!inCell) continue;
    const hasOuterTable = Boolean(inCell.parentElement?.closest("table"));
    if (!hasOuterTable) continue;
    snippets.push(table.outerHTML);
  }
  return snippets;
}

/**
 * Convert HTML string to Markdown
 *
 * @param html - HTML string to convert
 * @param options - Optional extraction / naming overrides
 * @returns Clean markdown string
 */
export function htmlToMarkdown(
  html: string,
  options?: HtmlToMarkdownOptions,
): string {
  if (!html || !html.trim()) {
    return "";
  }

  const doExtract = options?.extractNestedTables !== false; // default: true
  const tableNames = options?.tableNames;

  try {
    // Clean up common HTML issues before conversion
    const cleanHtml = html
      // Remove Word/Office conditional comments
      .replace(/<!--\[if.*?\]>.*?<!\[endif\]-->/gs, "")
      .replace(/<o:p>.*?<\/o:p>/gs, "")
      // Remove Excel ghost cells: <td style='mso-ignore:colspan'>...</td>
      // Excel emits N-1 empty placeholder <td>s after a <td colspan=N> so that
      // browsers render the correct column count. Turndown sees them as real
      // cells and produces phantom empty columns in the GFM table output.
      .replace(/<td[^>]*\bmso-ignore\s*:\s*colspan\b[^>]*>[\s\S]*?<\/td>/gi, "")
      // Remove mso-spacerun spans: <span style='mso-spacerun:yes'> </span>
      // Excel uses these for visual whitespace padding. Turndown passes the
      // styled span through as literal text including the style attribute,
      // which leaks "mso-spacerun:yes" into the markdown output.
      .replace(/<span[^>]*\bmso-spacerun\b[^>]*>[\s\S]*?<\/span>/gi, " ")
      // Remove empty paragraphs
      .replace(/<p>\s*<\/p>/gi, "")
      // Normalize whitespace in tags
      .replace(/>\s+</g, "> <");

    // Parse into a live DOM node so we can apply structural transforms before
    // handing off to Turndown (which accepts either a string or a Node).
    const root = document.createElement("div");
    root.innerHTML = cleanHtml;

    // Google Docs / Word markup → plain semantic HTML Turndown understands.
    normalizeOfficeHtml(root);

    // Lift nested tables out of cells — GFM tables cannot be nested.
    if (doExtract) {
      extractNestedTables(root, tableNames);
    }

    const markdown = turndown.turndown(root);

    // Post-process markdown without touching fenced code blocks
    return rewriteOutsideCode(markdown, (text) =>
      text.replace(/\n{3,}/g, "\n\n"),
    ).trim();
  } catch (error) {
    console.error("[Flow] Error converting HTML to markdown:", error);
    // Return empty string on error - caller should fall back to plain text
    throw error;
  }
}

// Create markdown-it instance for markdown → HTML conversion
const md = new MarkdownIt({
  html: true,
  breaks: true, // Preserve single newlines as <br> for plain text blocks
  linkify: true,
}).use(markdownItMark);

/**
 * Check if text looks like markdown (has syntax that needs parsing)
 *
 * @param text - Plain text to check
 * @returns true if text contains markdown syntax
 */
export function looksLikeMarkdown(text: string): boolean {
  if (!text) return false;

  // Check for common markdown patterns
  const markdownPatterns = [
    /^\|.+\|$/m, // Table rows
    /^\s*[-*+]\s+/m, // Unordered lists
    /^\s*\d+\.\s+/m, // Ordered lists
    /^#{1,6}\s+/m, // Headers
    /\*\*[^*]+\*\*/, // Bold
    /\*[^*]+\*/, // Italic (but not bold)
    /`[^`]+`/, // Inline code
    /^```/m, // Code blocks
    /^\s*>/m, // Blockquotes
    /\[.+\]\(.+\)/, // Links
    /!\[.*\]\(.+\)/, // Images
    /^---$/m, // Horizontal rules
    /^\s*- \[[ x]\]/im, // Task lists
  ];

  return markdownPatterns.some((pattern) => pattern.test(text));
}

/**
 * Convert markdown text to HTML for TipTap insertion
 *
 * @param markdown - Markdown string
 * @returns HTML string
 */
export function markdownToHtml(markdown: string): string {
  if (!markdown || !markdown.trim()) return "";
  return md.render(markdown);
}

/**
 * Check if clipboard data contains HTML
 *
 * @param clipboardData - ClipboardEvent data
 * @returns true if HTML content is present
 */
export function hasHtmlContent(clipboardData: DataTransfer | null): boolean {
  if (!clipboardData) return false;
  const html = clipboardData.getData("text/html");
  return Boolean(html && html.trim());
}

/**
 * Check if HTML content is "rich" enough to warrant conversion.
 * Simple wrappers (like VS Code's plain text in a span) should use plain text instead.
 *
 * @param html - HTML string
 * @param plainText - Plain text string
 * @returns true if HTML has meaningful formatting worth converting
 */
export function isRichHtml(html: string, plainText: string): boolean {
  if (!html || !plainText) return false;

  // If plain text itself is raw HTML source, user likely copied code.
  // Preserve literal text instead of converting/rendering rich content.
  const rawHtmlSourcePattern =
    /<!doctype|<html\b|<head\b|<body\b|<table\b|<tr\b|<td\b|<th\b|<style\b|<\/[a-z][^>]*>/i;
  if (rawHtmlSourcePattern.test(plainText)) {
    return false;
  }

  // Google Docs / Word lists carry structure only in classes and styles.
  if (OFFICE_HTML_RE.test(html)) {
    return true;
  }

  // Check if HTML has any meaningful formatting tags (quick check first)
  const formattingPattern =
    /<(strong|b|em|i|u|s|del|strike|a|h[1-6]|ul|ol|li|table|pre|code|blockquote|img)\b/i;
  if (formattingPattern.test(html)) {
    return true;
  }

  // Extract text content from HTML using regex (works in Node.js tests)
  const htmlTextContent = html
    .replace(/<[^>]*>/g, " ") // Remove all HTML tags
    .replace(/&nbsp;/g, " ") // Replace &nbsp;
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

  // Normalize whitespace for comparison
  const normalizedHtml = htmlTextContent.replace(/\s+/g, " ").trim();
  const normalizedPlain = plainText.replace(/\s+/g, " ").trim();

  // If text content differs, HTML has structure worth preserving
  return normalizedHtml !== normalizedPlain;
}

/**
 * Check if clipboard data contains an image
 *
 * @param clipboardData - ClipboardEvent data
 * @returns true if image content is present (even alongside text/html)
 */
export function hasImageContent(clipboardData: DataTransfer | null): boolean {
  if (!clipboardData) return false;
  const items = clipboardData.items;
  for (let i = 0; i < items.length; i++) {
    if (items[i].type.startsWith("image/")) {
      return true;
    }
  }
  return false;
}

/**
 * Check if clipboard data contains ONLY image content with no text/html present.
 * Used to distinguish a pure image copy (screenshot, file copy) from a webpage
 * copy that includes both HTML text and inline image data.
 *
 * @param clipboardData - ClipboardEvent data
 * @returns true only when at least one image/* item exists AND no text/html is present
 */
export function hasOnlyImageContent(
  clipboardData: DataTransfer | null,
): boolean {
  if (!clipboardData) return false;
  const items = clipboardData.items;
  let hasImage = false;
  for (let i = 0; i < items.length; i++) {
    if (items[i].type === "text/html") return false;
    if (items[i].type.startsWith("image/")) hasImage = true;
  }
  return hasImage;
}

/**
 * Get plain text from clipboard
 *
 * @param clipboardData - ClipboardEvent data
 * @returns Plain text string or empty string
 */
export function getPlainText(clipboardData: DataTransfer | null): string {
  if (!clipboardData) return "";
  return clipboardData.getData("text/plain") || "";
}

/**
 * Get HTML from clipboard
 *
 * @param clipboardData - ClipboardEvent data
 * @returns HTML string or empty string
 */
export function getHtmlContent(clipboardData: DataTransfer | null): string {
  if (!clipboardData) return "";
  return clipboardData.getData("text/html") || "";
}

/**
 * Parse fenced code block from text (supports ``` and ~~~ fences)
 *
 * @param text - Text that may contain a fenced code block
 * @returns Object with language and raw code content, or null if not fenced
 */
export function parseFencedCode(text: string): {
  language: string;
  content: string;
} | null {
  if (!text || !text.trim()) return null;

  const trimmed = text.trim();

  // Try triple backticks first (most common)
  // Language can contain word characters, hyphens, and underscores
  // Make newline before closing fence optional to handle empty blocks
  const backtickMatch = trimmed.match(/^```([\w-]+)?\n([\s\S]*?)\n?```$/);
  if (backtickMatch) {
    return {
      language: backtickMatch[1] || "",
      content: backtickMatch[2],
    };
  }

  // Try triple tildes
  const tildeMatch = trimmed.match(/^~~~([\w-]+)?\n([\s\S]*?)\n?~~~$/);
  if (tildeMatch) {
    return {
      language: tildeMatch[1] || "",
      content: tildeMatch[2],
    };
  }

  return null;
}

/**
 * Process paste event and return content ready for TipTap insertion
 *
 * @param clipboardData - ClipboardEvent data
 * @param options - Optional extraction / naming overrides forwarded to htmlToMarkdown
 * @returns Object with HTML content (for TipTap), conversion flags
 */
export function processPasteContent(
  clipboardData: DataTransfer | null,
  options?: HtmlToMarkdownOptions,
): {
  content: string;
  wasConverted: boolean;
  isImage: boolean;
  isHtml: boolean; // If true, content is HTML ready for TipTap
  isMarkdown: boolean; // If true, content is raw markdown for TipTap Markdown parser
} {
  if (!clipboardData) {
    return {
      content: "",
      wasConverted: false,
      isImage: false,
      isHtml: false,
      isMarkdown: false,
    };
  }

  // Only short-circuit for pure image clipboard (no text/html).
  // When clipboard has both text/html and image/* (e.g. webpage copy), process
  // the HTML so text content is not silently dropped (FR-006).
  if (hasOnlyImageContent(clipboardData)) {
    return {
      content: "",
      wasConverted: false,
      isImage: true,
      isHtml: false,
      isMarkdown: false,
    };
  }

  // Get both HTML and plain text
  const html = getHtmlContent(clipboardData);
  const plainText = getPlainText(clipboardData);

  // Case 1: Rich HTML from external source (Google Docs, Word, etc.)
  // Convert HTML → Markdown, then let TipTap's Markdown parser handle insertion.
  // This avoids a lossy markdown-it round-trip that loses task list semantics
  // (markdown-it doesn't render `- [x]` as proper checkboxes, so TipTap
  // wouldn't create taskItem nodes from the resulting HTML).
  if (html && isRichHtml(html, plainText)) {
    try {
      const markdown = htmlToMarkdown(html, options);
      if (markdown) {
        return {
          content: markdown,
          wasConverted: true,
          isImage: false,
          isHtml: false,
          isMarkdown: true,
        };
      }
    } catch {
      // Fall through to plain text handling
    }
  }

  // Case 2: Plain text that looks like markdown (tables, lists, headers, etc.)
  // Pass raw markdown to TipTap's Markdown parser for best fidelity
  if (plainText && looksLikeMarkdown(plainText)) {
    return {
      content: plainText,
      wasConverted: true,
      isImage: false,
      isHtml: false,
      isMarkdown: true,
    };
  }

  // Case 3: Plain text without markdown - let TipTap handle it
  return {
    content: plainText,
    wasConverted: false,
    isImage: false,
    isHtml: false,
    isMarkdown: false,
  };
}

// ── Safe insertion ──────────────────────────────────────────────────────────

/** Minimal surface of the editor needed to insert pasted content. */
type InsertCapableEditor = {
  commands: {
    insertContent: (value: Content, options?: InsertContentOptions) => boolean;
  };
};

/** What happened when pasted content was handed to the editor. */
export type PasteInsertOutcome =
  /** The content was inserted as intended. */
  | "inserted"
  /** Inserted via the HTML path — structure kept, some marks may be dropped. */
  | "repaired"
  /** Inserted as plain text. Formatting was lost. */
  | "plainText"
  /** Nothing was inserted. */
  | "failed";

/**
 * Convert plain text into literal paragraph nodes.
 *
 * Blank-line separated blocks become paragraphs; single newlines become hard
 * breaks. The result contains only `text` and `hardBreak` nodes, so it is
 * valid wherever a paragraph is allowed and cannot trip a schema check — which
 * is what makes it usable as a last-resort fallback. Passing the text to
 * `insertContent` as a string would re-enter HTML/markdown parsing and could
 * fail the same way the original insert did.
 */
export function plainTextToParagraphs(text: string): JSONContent[] {
  const normalized = (text || "").replace(/\r\n?/g, "\n");
  if (!normalized.trim()) return [];

  return normalized
    .split(/\n{2,}/)
    .map((block) => block.replace(/\s+$/, ""))
    .filter((block) => block.trim().length > 0)
    .map((block) => {
      const content: JSONContent[] = [];
      block.split("\n").forEach((line, index) => {
        if (index > 0) content.push({ type: "hardBreak" });
        if (line.length > 0) content.push({ type: "text", text: line });
      });
      return { type: "paragraph", content };
    });
}

/**
 * Plain text as an open paste slice: never parsed as HTML or Markdown.
 * Blank lines split paragraphs, single newlines become hard breaks, and the
 * slice is open on both sides so a single line lands inline at the cursor.
 * Returns null when the text is empty or the schema cannot hold it.
 */
export function plainTextToSlice(schema: Schema, text: string): Slice | null {
  const blocks = plainTextToParagraphs(text);
  if (blocks.length === 0) return null;
  try {
    const nodes = blocks.map((block) => PMNode.fromJSON(schema, block));
    return new Slice(Fragment.from(nodes), 1, 1);
  } catch {
    return null;
  }
}

/**
 * Insert pasted content, degrading by the smallest possible step rather than
 * throwing.
 *
 * TipTap's `insertContentAt` validates parsed content with `node.check()` and
 * lets ProseMirror's `RangeError: Invalid content for node …` /
 * `Invalid collection of marks …` escape. Because paste runs from a DOM event
 * listener, that exception is uncaught and takes the webview down mid-document.
 *
 * The ladder, in order of fidelity:
 *
 *   1. **markdown/HTML as given** — the intended path.
 *   2. **HTML re-parse** (`repaired`). ProseMirror's own `DOMParser` cannot
 *      emit an invalid document: it honours content expressions and mark
 *      exclusions while building, dropping only what does not fit. So routing
 *      the same content through HTML keeps headings, lists, links, tables and
 *      images — unlike a plain-text dump. This is upstream machinery, not a
 *      hand-written repair pass.
 *   3. **plain text** (`plainText`) — only when there is no HTML to re-parse.
 *      Formatting is lost, so this is a true last resort and is always reported.
 *
 * Every fall-through is logged with `console.error` (not `devLog`): a silent
 * downgrade that quietly strips the user's formatting is worse than the crash
 * it replaces, so it has to be visible in the output channel regardless of
 * debug mode.
 */
export function insertPastedContent(
  editor: InsertCapableEditor,
  value: Content,
  options?: InsertContentOptions,
  plainTextFallback?: string,
): PasteInsertOutcome {
  if (tryInsert(editor, value, options, "content did not fit the schema")) {
    return "inserted";
  }

  // Step 2 — re-parse through HTML so ProseMirror's DOMParser repairs it.
  const html = contentToHtml(value, options);
  if (html && tryInsert(editor, html, undefined, "HTML re-parse")) {
    return "repaired";
  }

  // Step 3 — literal text. Formatting is gone; callers must tell the user.
  const fallbackText =
    plainTextFallback ?? (typeof value === "string" ? value : "");
  const nodes = plainTextToParagraphs(fallbackText);
  if (nodes.length === 0) {
    console.error("[Flow] Paste: nothing insertable in the clipboard payload.");
    return "failed";
  }

  if (tryInsert(editor, nodes, undefined, "plain-text fallback")) {
    return "plainText";
  }
  return "failed";
}

/**
 * Run one rung of the ladder. Returns false — so the caller tries the next
 * rung — when the insert threw *or* when it reported that it did nothing.
 *
 * The boolean matters as much as the exception: `insertContentAt` returns false
 * without throwing when it cannot build the content (its only `return false`
 * sits before any transaction mutation, so falling through cannot double-insert).
 * Today that path needs `enableContentCheck`/`contentError` to be configured,
 * which this editor does not do — but treating a false return as success would
 * silently drop the entire paste the moment that changed, which is exactly the
 * failure this ladder exists to prevent.
 */
function tryInsert(
  editor: InsertCapableEditor,
  value: Content,
  options: InsertContentOptions | undefined,
  what: string,
): boolean {
  try {
    // Pasted HTML tables (headerless ones reach markdown as raw HTML via
    // turndown) must come back as editable tables, not raw HTML blocks.
    if (
      withEditableHtmlTables(() =>
        editor.commands.insertContent(value, options),
      )
    )
      return true;
    console.error(`[Flow] Paste: ${what} inserted nothing (command declined).`);
  } catch (error) {
    console.error(`[Flow] Paste: ${what} failed.`, error);
  }
  return false;
}

/**
 * Render `value` as an HTML string for the step-2 re-parse, or null when that
 * is not possible (non-string content, or nothing to convert).
 */
function contentToHtml(
  value: Content,
  options?: InsertContentOptions,
): string | null {
  if (typeof value !== "string" || !value.trim()) return null;

  // Markdown input must be rendered to HTML first; HTML input is already HTML.
  const isMarkdown =
    (options as { contentType?: string } | undefined)?.contentType ===
    "markdown";
  if (!isMarkdown) return value;

  try {
    const html = markdownToHtml(value);
    return html && html.trim() ? html : null;
  } catch (error) {
    console.error("[Flow] Paste: markdown→HTML conversion failed.", error);
    return null;
  }
}
