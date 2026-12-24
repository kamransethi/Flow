import type { TocBlockAttrs } from "../../../../shared/markdownExtensions";
import type { ProseMirrorJSON, WalkContext } from "../../types";

function extractLevel(content: ProseMirrorJSON[] | undefined): number {
  const text = (content ?? []).map((c) => c.text ?? "").join("");
  const match = /level:\s*(\d+)/.exec(text);
  return match ? Number(match[1]) : 2;
}

/**
 * Renders tocBlock for HTML export. PDF/DOCX have no native TOC macro
 * equivalent here (headless-Chrome print and html-to-docx don't compute one
 * from this marker) — emit a plain placeholder rather than silently dropping.
 */
export function visitHtml(
  node: { attrs: TocBlockAttrs; content?: ProseMirrorJSON[] },
  _ctx: WalkContext,
  _walk: (child: ProseMirrorJSON) => string,
): string {
  const maxLevel = extractLevel(node.content);
  return `<div class="toc-placeholder" data-max-level="${maxLevel}">[Table of Contents]</div>`;
}
