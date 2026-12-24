/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import type { JSONContent } from "@tiptap/core";

/** Matches a bullet (-, +, *) or ordered (digit.) marker with leading 2-space-per-level indentation. */
const LEADING_MARKER_RE = /^([ \t]*)([-+*]|\d+\.)[ \t]+/;

/** Matches an ATX heading marker (1-6 `#`s) at the start of a line. */
const HEADING_MARKER_RE = /^(#{1,6})[ \t]+/;

interface ClassifiedLine {
  kind: "plain" | "bullet" | "ordered" | "heading";
  depth: number;
  start?: number;
  level?: number;
  content: JSONContent[];
}

/** Splits the flat inline array into "lines" at each hardBreak boundary. */
function splitIntoLines(inline: JSONContent[]): JSONContent[][] {
  const lines: JSONContent[][] = [[]];
  for (const node of inline) {
    if (node.type === "hardBreak") {
      lines.push([]);
    } else {
      lines[lines.length - 1].push(node);
    }
  }
  return lines;
}

/**
 * Classifies a line by its leading text. Depth comes from indentation alone
 * (2 spaces/level, rounded); the marker character only distinguishes bullet
 * vs. ordered, never depth — this is what makes hand-edited/non-cycling
 * markers still parse correctly.
 */
function classifyLine(line: JSONContent[], forcePlain = false): ClassifiedLine {
  const [first, ...rest] = line;
  if (forcePlain || !first || first.type !== "text" || !first.text) {
    return { kind: "plain", depth: 0, content: line };
  }

  const headingMatch = HEADING_MARKER_RE.exec(first.text);
  if (headingMatch) {
    const [fullMatch, hashes] = headingMatch;
    const remainderText = first.text.slice(fullMatch.length);
    const remainder: JSONContent[] = remainderText
      ? [{ ...first, text: remainderText }]
      : [];
    return {
      kind: "heading",
      depth: 0,
      level: hashes.length,
      content: [...remainder, ...rest],
    };
  }

  const match = LEADING_MARKER_RE.exec(first.text);
  if (!match) {
    return { kind: "plain", depth: 0, content: line };
  }

  const [fullMatch, indent, marker] = match;
  const depth = Math.round(indent.length / 2);
  const remainderText = first.text.slice(fullMatch.length);
  const remainder: JSONContent[] = remainderText
    ? [{ ...first, text: remainderText }]
    : [];
  const content = [...remainder, ...rest];

  if (/^\d+\.$/.test(marker)) {
    return { kind: "ordered", depth, start: parseInt(marker, 10), content };
  }
  return { kind: "bullet", depth, content };
}

interface ListStackFrame {
  depth: number;
  kind: "bullet" | "ordered";
  listNode: JSONContent;
}

/**
 * Builds one nested list tree from a run of consecutive bullet/ordered lines
 * starting at `startIndex`. Stops (without consuming) as soon as a line at
 * or above the run's starting depth changes kind — that starts a new
 * sibling top-level block instead of nesting.
 */
function buildListTree(
  lines: ClassifiedLine[],
  startIndex: number,
): { node: JSONContent; consumed: number } {
  const rootDepth = lines[startIndex].depth;
  const rootKind = lines[startIndex].kind as "bullet" | "ordered";
  const stack: ListStackFrame[] = [];
  let root: JSONContent | null = null;
  let i = startIndex;

  for (; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.kind === "plain" || line.kind === "heading") break;

    if (
      i > startIndex &&
      line.depth <= rootDepth &&
      (line.depth !== rootDepth || line.kind !== rootKind)
    ) {
      break; // a different top-level list starts here — let the caller handle it
    }

    while (
      stack.length > 0 &&
      (stack[stack.length - 1].depth > line.depth ||
        (stack[stack.length - 1].depth === line.depth &&
          stack[stack.length - 1].kind !== line.kind))
    ) {
      stack.pop();
    }

    const listItem: JSONContent = {
      type: "listItem",
      content: [{ type: "paragraph", content: line.content }],
    };

    if (stack.length === 0) {
      const listNode: JSONContent = {
        type: line.kind === "ordered" ? "orderedList" : "bulletList",
        content: [listItem],
      };
      if (
        line.kind === "ordered" &&
        line.start !== undefined &&
        line.start !== 1
      ) {
        listNode.attrs = { start: line.start };
      }
      root = root ?? listNode;
      stack.push({
        depth: line.depth,
        kind: line.kind as "bullet" | "ordered",
        listNode,
      });
    } else {
      const top = stack[stack.length - 1];
      if (top.depth === line.depth && top.kind === line.kind) {
        (top.listNode.content as JSONContent[]).push(listItem);
      } else {
        const parentItems = top.listNode.content as JSONContent[];
        const parentItem = parentItems[parentItems.length - 1];
        const childList: JSONContent = {
          type: line.kind === "ordered" ? "orderedList" : "bulletList",
          content: [listItem],
        };
        if (
          line.kind === "ordered" &&
          line.start !== undefined &&
          line.start !== 1
        ) {
          childList.attrs = { start: line.start };
        }
        (parentItem.content as JSONContent[]).push(childList);
        stack.push({
          depth: line.depth,
          kind: line.kind as "bullet" | "ordered",
          listNode: childList,
        });
      }
    }
  }

  return { node: root as JSONContent, consumed: i - startIndex };
}

/**
 * Converts the flat inline JSONContent array TipTap-Markdown produces for a
 * table cell (h.parseInline(cell.tokens) — text + hardBreak nodes only) into
 * a sequence of real block nodes: plain paragraphs, nested
 * bulletList/orderedList/listItem trees for lines starting with a
 * `-`/`+`/`*`/`N.` marker at 2-space-per-level indentation, and heading nodes
 * for lines starting with a `#`-`######` ATX marker (each on its own block,
 * never merged into a surrounding paragraph).
 */
export function buildTableCellBlocks(
  inline: JSONContent[],
  rawCellText?: string,
): JSONContent[] {
  const escapedLines = rawCellText
    ? rawCellText
        .split(/<br\s*\/?>|\r?\n/i)
        .map((line) => /^(?:\s*\\[-+*#]|\s*\d+\\[.)])/.test(line))
    : [];
  const lines = splitIntoLines(inline).map((line, index) =>
    classifyLine(line, escapedLines[index] === true),
  );
  const blocks: JSONContent[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.kind === "heading") {
      blocks.push({
        type: "heading",
        attrs: { level: line.level },
        content: line.content,
      });
      i += 1;
      continue;
    }

    if (line.kind === "plain") {
      const paragraphContent: JSONContent[] = [...line.content];
      i += 1;
      while (i < lines.length && lines[i].kind === "plain") {
        paragraphContent.push({ type: "hardBreak" }, ...lines[i].content);
        i += 1;
      }
      blocks.push({ type: "paragraph", content: paragraphContent });
      continue;
    }

    const { node, consumed } = buildListTree(lines, i);
    blocks.push(node);
    i += consumed;
  }

  return blocks.length > 0 ? blocks : [{ type: "paragraph", content: [] }];
}
