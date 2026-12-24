/**
 * findReportedLink — where, in the editor's ProseMirror document, is the
 * link that Link health reported on a Markdown source line?
 *
 * The editor has no source-line map, so the link is found by its target:
 * every link with the reported target is collected in document order, and
 * the report's own order picks which one (a broken target is broken at every
 * occurrence in the same note, so the k-th report for a target is the k-th
 * link to it). Falls back to the first text match of the target.
 */

import type { Mark, Node as PmNode } from "@tiptap/pm/model";
import { cleanNoteTarget } from "../../shared/noteResolution";
import type { LinkHealthDocumentReportPayload } from "../../shared/payloads/linkHealthPayloads";

export interface ReportedLink {
  rawTarget: string;
  lineNumber: number;
  wikilink: boolean;
}

/** Wikilink names compare like the host's normalizeWikiLinkTarget. */
function noteKey(target: string): string {
  return cleanNoteTarget(target)
    .toLowerCase()
    .replace(/\.(md|markdown)$/, "")
    .trim();
}

function reportedLinks(
  report: LinkHealthDocumentReportPayload,
): ReportedLink[] {
  return [
    ...report.entries.map((e) => ({
      rawTarget: e.rawTarget,
      lineNumber: e.lineNumber,
      wikilink: e.linkType === "wikilink" || e.reason === "unresolved-wikilink",
    })),
    ...report.ambiguous.map((a) => ({
      rawTarget: a.rawTarget,
      lineNumber: a.lineNumber,
      wikilink: true,
    })),
  ].sort((a, b) => a.lineNumber - b.lineNumber);
}

/** An href compared without its `#fragment`, as the Links tab groups them. */
function hrefWithoutFragment(href: unknown): string {
  return String(href ?? "").split("#")[0];
}

export function linkMark(node: PmNode | null | undefined): Mark | undefined {
  return node?.marks.find((m) => m.type.name === "link");
}

/** End of the run of text carrying the same link mark that starts at `pos`. */
export function linkRunEnd(doc: PmNode, pos: number, href: unknown): number {
  const $pos = doc.resolve(pos);
  const parent = $pos.parent;
  let offset = $pos.parentOffset;
  for (let index = $pos.index(); index < parent.childCount; index++) {
    const child = parent.child(index);
    if (linkMark(child)?.attrs.href !== href) break;
    offset += child.nodeSize;
  }
  return pos + offset - $pos.parentOffset;
}

/**
 * Document positions of every link to `link`'s target, in order. With
 * `ignoreFragment` a markdown link matches on its path alone.
 */
export function linkOccurrences(
  doc: PmNode,
  link: ReportedLink,
  ignoreFragment = false,
): number[] {
  const wanted = link.wikilink ? noteKey(link.rawTarget) : link.rawTarget;
  const sameHref = (href: unknown): boolean =>
    ignoreFragment
      ? hrefWithoutFragment(href) === hrefWithoutFragment(wanted)
      : href === wanted;
  const found: number[] = [];
  let markEnd = -1;
  doc.descendants((node, pos) => {
    const name = node.type.name;
    if (name === "wikilink") {
      const id = String(node.attrs.identifier ?? "");
      if (link.wikilink && noteKey(id) === wanted) found.push(pos);
      return false;
    }
    if (link.wikilink) return true;
    if (name === "markdownFileLink" && sameHref(node.attrs.href)) {
      found.push(pos);
      return false;
    }
    if (name === "image" && sameHref(node.attrs.src)) {
      found.push(pos);
      return false;
    }
    if (node.isText) {
      const linked = node.marks.some(
        (m) => m.type.name === "link" && sameHref(m.attrs.href),
      );
      // A link split over several text nodes (bold inside it) counts once.
      if (linked && pos !== markEnd) found.push(pos);
      markEnd = linked ? pos + node.nodeSize : -1;
    }
    return true;
  });
  return found;
}

/** First text occurrence of `text`, or null. */
function textMatch(doc: PmNode, text: string): number | null {
  if (!text) return null;
  let hit: number | null = null;
  doc.descendants((node, pos) => {
    if (hit !== null) return false;
    if (node.isText && node.text) {
      const at = node.text.indexOf(text);
      if (at !== -1) hit = pos + at;
    }
    return true;
  });
  return hit;
}

/**
 * Position of the link reported on `lineNumber`, or null when it is not in
 * the document (any more).
 */
export function findReportedLinkPosition(
  doc: PmNode,
  report: LinkHealthDocumentReportPayload,
  lineNumber: number,
  rawTarget?: string,
): number | null {
  const links = reportedLinks(report);
  // Several links can share a line; `rawTarget` picks the right one.
  const link = links.find(
    (l) =>
      l.lineNumber === lineNumber &&
      (rawTarget === undefined || l.rawTarget === rawTarget),
  );
  if (!link) return null;
  const sameTarget = links.filter(
    (l) => l.wikilink === link.wikilink && l.rawTarget === link.rawTarget,
  );
  const ordinal = sameTarget.indexOf(link);
  const positions = linkOccurrences(doc, link);
  if (positions.length > 0) {
    return positions[Math.min(ordinal, positions.length - 1)];
  }
  return textMatch(doc, link.rawTarget);
}
