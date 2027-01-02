/**
 * Locate the inline diagram fence an editor opened, ignoring syntax that the
 * note editor does not render as a fence (fences inside HTML/Obsidian
 * comments). Blockquoted fences are matched with their quote prefix stripped.
 */
import {
  findFencedBlockRanges,
  type CodeRange,
  type FencedBlockRange,
} from "./markdownCodeRanges";
import { maskMarkdownCode } from "./markdownCode";
import { parseObsidianComments } from "./reviewComments";

function normalizeFenceBody(body: string): string {
  return body.replace(/\r\n?/g, "\n");
}

function commentRanges(content: string): CodeRange[] {
  // Code is blanked first so a `<!--` shown as code (and a fence's own
  // flow-preview comment) is never treated as a document comment.
  const codeMasked = maskMarkdownCode(content);
  const ranges: CodeRange[] = [];
  for (const match of codeMasked.matchAll(/<!--[\s\S]*?(?:-->|$)/g)) {
    const start = match.index ?? 0;
    ranges.push([start, start + match[0].length]);
  }
  for (const comment of parseObsidianComments(codeMasked, [])) {
    ranges.push([comment.start, comment.end]);
  }
  return ranges;
}

function inComment(offset: number, ranges: readonly CodeRange[]): boolean {
  return ranges.some(([start, end]) => offset >= start && offset < end);
}

/**
 * Locate the fence a note editor opened, guarded by the original body.
 * `ordinal` is the 1-based index among rendered fences of `lang` when the
 * editor opened. With an ordinal the same ordinal must still hold the
 * original body (never guess another block); without one the body must match
 * exactly one fence. Missing, changed, commented or ambiguous targets refuse.
 */
export function findFenceForEdit(
  content: string,
  lang: string,
  originalBody: string,
  ordinal?: number,
  aliases: readonly string[] = [],
): FencedBlockRange | null {
  const comments = commentRanges(content);
  const wanted = normalizeFenceBody(originalBody);
  const accepted = new Set(
    [lang, ...aliases].map((value) => value.toLowerCase()),
  );
  const blocks = findFencedBlockRanges(content)
    .filter((block) => accepted.has(block.lang))
    .filter((block) => !inComment(block.openLineOffset, comments));
  if (
    typeof ordinal === "number" &&
    Number.isInteger(ordinal) &&
    ordinal >= 1
  ) {
    const byOrdinal = blocks[ordinal - 1];
    return byOrdinal && normalizeFenceBody(byOrdinal.body) === wanted
      ? byOrdinal
      : null;
  }
  const matches = blocks.filter(
    (block) => normalizeFenceBody(block.body) === wanted,
  );
  return matches.length === 1 ? matches[0] : null;
}
