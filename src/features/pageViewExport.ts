import type {
  NodeVisitor,
  ProseMirrorJSON,
  WalkContext,
} from "./documentSerializer/types";
import { walkPmJson } from "./documentSerializer/walker";

/** Legacy page-break element recognized by @turbodocx/html-to-docx. */
export const PAGE_BREAK_HTML = '<div class="page-break"></div>';

function isPageBreakNode(node: ProseMirrorJSON): boolean {
  return node.type === "horizontalRule";
}

function hasContent(nodes: ProseMirrorJSON[]): boolean {
  return nodes.some(
    (node) => !isPageBreakNode(node) && node.type !== "blankLinePlaceholder",
  );
}

/**
 * Splits top-level nodes at horizontal rules into export pages. Leading,
 * trailing and consecutive dividers collapse so export never emits a blank
 * page. A divider-free document yields one page with its original nodes.
 */
export function splitPageViewPages(doc: ProseMirrorJSON): ProseMirrorJSON[][] {
  const pages: ProseMirrorJSON[][] = [];
  let current: ProseMirrorJSON[] = [];
  for (const node of doc.content ?? []) {
    if (isPageBreakNode(node)) {
      if (hasContent(current)) pages.push(current);
      current = [];
      continue;
    }
    current.push(node);
  }
  if (hasContent(current)) pages.push(current);
  return pages;
}

/**
 * Renders a document with top-level dividers as page breaks. Returns the same
 * HTML as `walkPmJson` when there are no dividers.
 */
export function renderPageViewExportHtml(
  doc: ProseMirrorJSON,
  renderer: NodeVisitor,
  context: WalkContext,
): string {
  const pages = splitPageViewPages(doc);
  if (pages.length === 0) return walkPmJson(doc, renderer, context);
  return pages
    .map((content) => walkPmJson({ type: "doc", content }, renderer, context))
    .join(PAGE_BREAK_HTML);
}
