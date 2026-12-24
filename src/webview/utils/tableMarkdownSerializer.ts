/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * Custom table markdown serializer that preserves hardBreak nodes inside table cells.
 *
 * The default @tiptap/extension-table renderTableToMarkdown calls `collapseWhitespace()`
 * on each cell's rendered text, which obliterates line breaks (hardBreaks render as "  \n"
 * which collapseWhitespace turns into a space). This custom serializer walks the cell's
 * JSON content directly, rendering text with marks and converting hardBreak nodes to `<br>`
 * before any whitespace normalization occurs.
 */

import {
  CHARACTER_REFERENCE_MARK,
  escapeMarkdownText,
  renderCharacterReference,
  type EscapeContext,
} from "./markdownEscaper";
import type { JSONContent, MarkdownRendererHelpers } from "@tiptap/core";
import { isSafeCssColor } from "../../shared/cssColor";
import { renderMarkdownLink } from "./markdownLink";

/**
 * Recursively render a block node to HTML, allowing list items, headings, etc. inside tables.
 * Inline content converts hardBreak nodes to `<br>`.
 */
const BULLET_MARKERS = ["-", "+", "*"] as const;

type InlineMark = { type: string; attrs?: Record<string, unknown> };

/**
 * "markdown" — the original GFM-pipe-table cell mode: hardBreak/list-item/
 * blockquote joins use `<br>` (a pipe-table cell can't hold a literal
 * newline) and inline marks render as markdown syntax (`**bold**`).
 * "plain" — for CSV-style cell export: joins use real `\n` (a quoted CSV
 * cell can hold one) and marks are dropped, since markdown syntax would
 * show as literal characters in Excel.
 */
export type CellTextMode = "markdown" | "plain";

function lineBreakFor(mode: CellTextMode): string {
  return mode === "markdown" ? "<br>" : "\n";
}

/**
 * Escape literal `|` characters so they don't get mistaken for GFM pipe-table
 * cell boundaries. Verified against `marked` (this project's markdown parser):
 * an unescaped `|` anywhere in a cell — including inside inline code — breaks
 * table-row detection entirely, while `\|` round-trips back to a literal `|`
 * text token via marked's `splitCells` unescaping. Only applies in "markdown"
 * mode; "plain" (CSV export) cells use real delimiters/quoting instead.
 */
export function escapeTablePipes(text: string): string {
  return text.replace(/\|/g, "\\|");
}

function codeSpan(text: string): string {
  const longestRun = Math.max(
    0,
    ...Array.from(text.matchAll(/`+/g), (match) => match[0].length),
  );
  const fence = "`".repeat(longestRun + 1);
  const needsPadding =
    text.startsWith("`") ||
    text.endsWith("`") ||
    (text.startsWith(" ") && text.endsWith(" ") && text.trim().length > 0);
  const pad = needsPadding ? " " : "";
  return `${fence}${pad}${text}${pad}${fence}`;
}

interface InlineContext {
  lineStart: boolean;
  blockStart: boolean;
  headingEnd: boolean;
}

function applyMarks(
  text: string,
  marks: InlineMark[] | undefined,
  mode: CellTextMode,
  ctx: EscapeContext,
): string {
  if (mode === "plain") return text;

  const linkMark = marks?.find((m) => m.type === "link");
  const inlineMarks = (marks ?? []).filter((m) => m.type !== "link");
  const reference = marks?.find((m) => m.type === CHARACTER_REFERENCE_MARK);
  const referenceSource =
    reference && renderCharacterReference(text, reference.attrs?.["raw"]);
  const hasCode = inlineMarks.some((m) => m.type === "code");

  let result =
    referenceSource !== null && referenceSource !== undefined
      ? referenceSource
      : hasCode
        ? text
        : escapeMarkdownText(text, ctx);

  for (const mark of inlineMarks) {
    switch (mark.type) {
      case "bold":
        result = `**${result}**`;
        break;
      case "italic":
        result = `_${result}_`;
        break;
      case "code":
        result = codeSpan(result);
        break;
      case "highlight":
        result = `<mark>${result}</mark>`;
        break;
      case "strike":
        result = `~~${result}~~`;
        break;
      case "underline":
        // HTML form: `++x++` is a non-standard extension other renderers
        // show literally.
        result = `<u>${result}</u>`;
        break;
      case "textStyle": {
        const color = mark.attrs?.["color"] as string | undefined;
        // Allowlisted: the value lands inside a style attribute in the saved
        // markdown, so anything but a plain CSS color is dropped.
        if (color && isSafeCssColor(color)) {
          result = `<span style="color: ${color}">${result}</span>`;
        }
        break;
      }
      default:
        break;
    }
  }

  if (linkMark) {
    const href = (linkMark.attrs?.["href"] as string | undefined) ?? "";
    const title = (linkMark.attrs?.["title"] as string | undefined) ?? "";
    result = renderMarkdownLink(result, href, title);
  }

  return result;
}

function marksKey(marks: InlineMark[] | undefined): string {
  return JSON.stringify((marks ?? []).map((m) => [m.type, m.attrs ?? null]));
}

function hasInlineWrapper(marks: InlineMark[] | undefined): boolean {
  return (marks ?? []).some((m) => m.type !== CHARACTER_REFERENCE_MARK);
}

function renderBlockNode(
  node: JSONContent,
  h: MarkdownRendererHelpers | undefined,
  mode: CellTextMode,
  depth = 0,
): string {
  if (!node) return "";

  const lineBreak = lineBreakFor(mode);

  // Helper to render inline content and preserve line breaks
  const renderInline = (
    nodes: JSONContent[] | undefined,
    context: Partial<InlineContext> = {},
  ): string => {
    if (!nodes) return "";
    const blockContext: InlineContext = {
      lineStart: context.lineStart ?? false,
      blockStart: context.blockStart ?? false,
      headingEnd: context.headingEnd ?? false,
    };
    let text = "";
    let lineStart = blockContext.lineStart;
    let firstLine = true;

    for (let i = 0; i < nodes.length; i++) {
      const inline = nodes[i];
      if (inline.type === "hardBreak" || inline.type === "hard_break") {
        text += lineBreak;
        lineStart = true;
        firstLine = false;
      } else if (inline.type === "text") {
        const marks = inline.marks as InlineMark[] | undefined;
        const previous = nodes[i - 1];
        const next = nodes[i + 1];
        const wrapped = hasInlineWrapper(marks);
        const samePrevious =
          previous?.type === "text" &&
          marksKey(previous.marks as InlineMark[] | undefined) ===
            marksKey(marks);
        const sameNext =
          next?.type === "text" &&
          marksKey(next.marks as InlineMark[] | undefined) === marksKey(marks);
        const prev = wrapped
          ? lineStart
            ? ""
            : null
          : samePrevious
            ? (previous.text ?? "").slice(-1)
            : i === 0
              ? lineStart
                ? ""
                : null
              : previous?.type === "hardBreak" ||
                  previous?.type === "hard_break"
                ? ""
                : null;
        const nextEdge = wrapped
          ? null
          : sameNext
            ? (next.text ?? "").slice(0, 1)
            : i === nodes.length - 1
              ? ""
              : next?.type === "hardBreak" || next?.type === "hard_break"
                ? ""
                : null;
        const linkMark = marks?.find((m) => m.type === "link");
        text += applyMarks(inline.text || "", marks, mode, {
          prev,
          next: nextEdge,
          lineStart,
          blockStart: lineStart && firstLine && blockContext.blockStart,
          listItemStart: false,
          inLink: Boolean(linkMark),
          headingEnd: blockContext.headingEnd && i === nodes.length - 1,
        });
        lineStart = false;
        firstLine = false;
      } else if (inline.content) {
        text += renderInline(inline.content);
        lineStart = false;
        firstLine = false;
      } else {
        text += h ? h.renderChildren([inline] as unknown as JSONContent[]) : "";
        lineStart = false;
        firstLine = false;
      }
    }
    return text;
  };

  switch (node.type) {
    case "paragraph": {
      return renderInline(node.content, { lineStart: true, blockStart: true });
    }
    case "heading": {
      // Literal ATX markers, not <hN> HTML — this is what buildTableCellBlocks
      // (tableCellListParser.ts) parses back on load, so a heading typed or
      // pasted into a cell round-trips to disk unchanged instead of getting
      // rewritten as HTML on every save.
      const level = Math.max(1, Math.min(6, node.attrs?.level || 1));
      const content = renderInline(node.content, { headingEnd: true });
      return `${"#".repeat(level)} ${content}`;
    }
    case "bulletList": {
      // Nested lists use alternating markers: -, +, * (per GFM convention).
      // Items are joined with the mode's line break — a GFM pipe-table cell
      // can't hold a raw newline, but a quoted CSV cell can (see lineBreakFor).
      const marker = BULLET_MARKERS[depth % BULLET_MARKERS.length];
      const indent = "  ".repeat(depth);
      const lines: string[] = [];
      for (const item of node.content || []) {
        // item is a listItem — separate its paragraph text from nested lists
        let mainText = "";
        const nested: string[] = [];
        for (const child of item.content || []) {
          if (child.type === "bulletList" || child.type === "orderedList") {
            nested.push(renderBlockNode(child, h, mode, depth + 1));
          } else {
            mainText = renderBlockNode(child, h, mode, depth);
          }
        }
        lines.push(`${indent}${marker} ${mainText}`);
        for (const n of nested) lines.push(n);
      }
      return lines.join(lineBreak);
    }
    case "orderedList": {
      // Ordered list inside table cell — indented per depth, numbered.
      // Items are joined with the mode's line break (see bulletList above).
      const indent = "  ".repeat(depth);
      let index = node.attrs?.start || 1;
      const lines: string[] = [];
      for (const item of node.content || []) {
        let mainText = "";
        const nested: string[] = [];
        for (const child of item.content || []) {
          if (child.type === "bulletList" || child.type === "orderedList") {
            nested.push(renderBlockNode(child, h, mode, depth + 1));
          } else {
            mainText = renderBlockNode(child, h, mode, depth);
          }
        }
        lines.push(`${indent}${index++}. ${mainText}`);
        for (const n of nested) lines.push(n);
      }
      return lines.join(lineBreak);
    }
    case "listItem": {
      // listItem is only reached via the default fallback path (non-list parent).
      // In normal flow, bulletList/orderedList handle listItem content directly above.
      const content = (node.content || [])
        .map((n) => renderBlockNode(n, h, mode, depth))
        .join("");
      return content;
    }
    case "blockquote": {
      const content = (node.content || [])
        .map((n) => renderBlockNode(n, h, mode, depth))
        .join(lineBreak);
      return mode === "markdown"
        ? `<blockquote>${content}</blockquote>`
        : content
            .split(lineBreak)
            .map((line) => `> ${line}`)
            .join(lineBreak);
    }
    case "githubAlert": {
      const alertType = node.attrs?.alertType || "NOTE";
      const content = (node.content || [])
        .map((n) => renderBlockNode(n, h, mode, depth))
        .join(lineBreak);
      return mode === "markdown"
        ? `<blockquote>[!${alertType}]${lineBreak}${content}</blockquote>`
        : `[!${alertType}]${lineBreak}${content
            .split(lineBreak)
            .map((line) => `> ${line}`)
            .join(lineBreak)}`;
    }
    default: {
      if (node.type === "text") {
        return applyMarks(
          node.text || "",
          node.marks as InlineMark[] | undefined,
          mode,
          {
            prev: null,
            next: null,
            lineStart: false,
            blockStart: false,
            listItemStart: false,
            inLink: false,
            headingEnd: false,
          },
        );
      }
      if (node.content) {
        // Fallback for unhandled blocks with content (like codeBlock inside a table, if allowed)
        return node.content
          .map((n) => renderBlockNode(n, h, mode, depth))
          .join(lineBreak);
      }
      // Truly unhandled node, let the default renderer try
      return h ? h.renderChildren([node] as unknown as JSONContent[]) : "";
    }
  }
}

/**
 * Render a single cell's JSON content to a string, preserving line breaks.
 * Also converts internal block nodes (Headings, Lists, Blockquotes) into
 * HTML elements when `mode` is "markdown", because GFM tables don't
 * support markdown block syntax — "plain" mode (CSV export) skips that,
 * since a quoted CSV cell can hold real block structure via newlines.
 */
export function renderCellContent(
  cellNode: JSONContent,
  h: MarkdownRendererHelpers | undefined,
  mode: CellTextMode = "markdown",
): string {
  if (!cellNode.content || cellNode.content.length === 0) {
    return "";
  }

  const parts: string[] = [];

  for (const block of cellNode.content) {
    const rendered = renderBlockNode(block, h, mode);
    parts.push(mode === "markdown" ? escapeTablePipes(rendered) : rendered);
  }

  // Blocks inside a pipe-table cell join with <br>; plain CSV cells use a
  // real newline. No internal string sentinel: literal text must survive.
  const joined = parts.join(lineBreakFor(mode));

  // Only collapse spaces, NOT newlines — preserve <br> markers
  return (joined || "").trimEnd();
}

export function renderTableToMarkdownWithBreaks(
  node: JSONContent,
  h: MarkdownRendererHelpers,
): string {
  if (!node || !node.content || node.content.length === 0) {
    return "";
  }

  type RenderedCell = { text: string; isHeader: boolean; align: unknown };
  const rows: RenderedCell[][] = [];

  node.content.forEach((rowNode) => {
    const cells: RenderedCell[] = [];
    if (rowNode.content) {
      rowNode.content.forEach((cellNode) => {
        const text = renderCellContent(cellNode, h, "markdown");
        const isHeader = cellNode.type === "tableHeader";
        cells.push({ text, isHeader, align: cellNode.attrs?.["align"] });
      });
    }
    rows.push(cells);
  });

  const columnCount = rows.reduce((max, r) => Math.max(max, r.length), 0);
  if (columnCount === 0) return "";

  // For column width computation, we need the display length (without <br> tags)
  const displayLen = (text: string) => {
    // Split on markers to get the longest segment for column width
    const segments = text.split(
      new RegExp("§§|<br>|" + String.fromCharCode(31)),
    );
    return Math.max(...segments.map((s) => s.length), 0);
  };

  const colWidths = new Array(columnCount).fill(0);
  rows.forEach((r) => {
    for (let i = 0; i < columnCount; i += 1) {
      const len = displayLen(r[i]?.text || "");
      if (len > colWidths[i]) colWidths[i] = len;
      if (colWidths[i] < 3) colWidths[i] = 3;
    }
  });

  const pad = (s: string, width: number) =>
    s + " ".repeat(Math.max(0, width - displayLen(s)));

  const headerRow = rows[0];
  const hasHeader = headerRow.some((c) => c.isHeader);

  // No framing newlines: the parent already separates blocks with a blank
  // line, so a leading/trailing "\n" here wrote two blank lines around every
  // table on save.
  let out = "";

  const headerTexts = new Array(columnCount)
    .fill(0)
    .map((_, i) =>
      hasHeader ? (headerRow[i] && headerRow[i].text) || "" : "",
    );

  out += `| ${headerTexts.map((t, i) => pad(t, colWidths[i])).join(" | ")} |\n`;
  // Column alignment comes from the first row's cell (the header row when
  // present), which is where the parser stores the GFM delimiter alignment.
  const separator = (width: number, align: unknown) => {
    const w = Math.max(3, width);
    if (align === "left") return `:${"-".repeat(w - 1)}`;
    if (align === "center") return `:${"-".repeat(w - 2)}:`;
    if (align === "right") return `${"-".repeat(w - 1)}:`;
    return "-".repeat(w);
  };
  out += `| ${colWidths.map((w, i) => separator(w, headerRow[i]?.align)).join(" | ")} |\n`;

  const body = hasHeader ? rows.slice(1) : rows;
  body.forEach((r) => {
    out += `| ${new Array(columnCount)
      .fill(0)
      .map((_, i) => pad((r[i] && r[i].text) || "", colWidths[i]))
      .join(" | ")} |\n`;
  });

  return out.replace(/\n$/, "");
}
