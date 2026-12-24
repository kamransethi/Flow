/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import type { JSONContent } from "@tiptap/core";
import {
  formatIconId,
  formatIconShortcode,
  parseIconId,
  parseIconShortcode,
} from "../../shared/iconRef";

/**
 * A panels-mode cell stores its icon as the `panelIcon` cell attribute (an
 * icon id: bare `check` for a codicon, `ph:rocket-bold` for other sets). On
 * disk it is the cell's first line — `:check:` or `:icon[ph:rocket-bold]:` —
 * so a panel stays an ordinary GFM table cell:
 * `:check:<br>Option A<br>- one`. These helpers translate between the two
 * forms at the markdown boundary only; all other cell content is
 * parsed/serialized by the shared table code.
 */

type CellNode = JSONContent & { attrs?: Record<string, unknown> };

function mapCells(
  table: JSONContent,
  fn: (cell: CellNode) => CellNode,
): JSONContent {
  return {
    ...table,
    content: table.content?.map((row) => ({
      ...row,
      content: row.content?.map(fn),
    })),
  };
}

/** Splits a leading icon shortcode line off a cell's first paragraph. */
function extractIcon(cell: CellNode): CellNode {
  const [first, ...rest] = cell.content ?? [];
  if (first?.type !== "paragraph") return cell;
  const inline = first.content ?? [];
  const breakAt = inline.findIndex((n) => n.type === "hardBreak");
  const head = breakAt === -1 ? inline : inline.slice(0, breakAt);
  const ref =
    head.length === 1 && head[0].type === "text"
      ? parseIconShortcode(head[0].text ?? "")
      : null;
  if (!ref) return cell;

  const tail = breakAt === -1 ? [] : inline.slice(breakAt + 1);
  const content = [
    ...(tail.length > 0 ? [{ ...first, content: tail }] : []),
    ...rest,
  ];
  return {
    ...cell,
    attrs: { ...cell.attrs, panelIcon: formatIconId(ref) },
    content: content.length > 0 ? content : [{ type: "paragraph" }],
  };
}

/**
 * Icon id → shortcode. An id `parseIconId` rejects (only reachable from a
 * hand-edited attr) is written the way it always was, `:id:`, so nothing is
 * lost on save.
 */
function iconShortcode(id: string): string {
  const ref = parseIconId(id);
  return ref ? formatIconShortcode(ref) : `:${id}:`;
}

/** Prepends a cell's `panelIcon` attribute as a leading shortcode line. */
function injectIcon(cell: CellNode): CellNode {
  const id = cell.attrs?.panelIcon;
  if (typeof id !== "string" || !id) return cell;
  const iconLine: JSONContent = {
    type: "text",
    text: iconShortcode(id),
  };
  const [first, ...rest] = cell.content ?? [];
  const firstIsEmpty =
    cell.content?.length === 1 &&
    first.type === "paragraph" &&
    !first.content?.length;
  if (firstIsEmpty) {
    return { ...cell, content: [{ type: "paragraph", content: [iconLine] }] };
  }
  if (first?.type === "paragraph") {
    return {
      ...cell,
      content: [
        {
          ...first,
          content: [iconLine, { type: "hardBreak" }, ...(first.content ?? [])],
        },
        ...rest,
      ],
    };
  }
  return {
    ...cell,
    content: [
      { type: "paragraph", content: [iconLine] },
      ...(cell.content ?? []),
    ],
  };
}

/** Markdown → editor: lift each cell's leading icon line into `panelIcon`. */
export function extractPanelIcons(table: JSONContent): JSONContent {
  return mapCells(table, extractIcon);
}

/** Editor → markdown: write each cell's `panelIcon` back as a leading line. */
export function injectPanelIcons(table: JSONContent): JSONContent {
  return mapCells(table, injectIcon);
}
