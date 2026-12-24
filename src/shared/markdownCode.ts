/**
 * Code-awareness for raw Markdown text: fenced blocks (``` and ~~~, with the
 * CommonMark length rule) and inline code spans. Text written as code is
 * documentation, not a link, tag or heading, so anything that scans or
 * rewrites Markdown source with regexes must leave it alone.
 *
 * Not handled: indented (4-space) code blocks, which can't be told apart from
 * list continuation without a full parser.
 *
 * Pure, no `vscode`; usable from the host, the MCP server and the webview.
 */

import { findCodeRanges } from "./markdownCodeRanges";
import { maskObsidianComments } from "./reviewComments";
import type { CodeRange } from "./markdownCodeRanges";

export {
  fencedLineMask,
  findCodeRanges,
  findFencedBlocks,
  markdownFenceFor,
  type CodeRange,
  type FencedBlock,
} from "./markdownCodeRanges";

/**
 * `content` with code replaced by spaces. Same length, same line breaks, so
 * match indices and line numbers map straight onto the original.
 */
export function maskMarkdownCode(
  content: string,
  options: MaskOptions = {},
): string {
  let out = content;
  if (content.includes("`") || content.includes("~~~")) {
    out = "";
    let pos = 0;
    for (const [start, end] of findCodeRanges(content)) {
      out += content.slice(pos, start);
      out += blank(content.slice(start, end));
      pos = end;
    }
    out += content.slice(pos);
  }
  // After code is blanked, so a `<!--` shown as code doesn't open a comment.
  // An unclosed comment runs to the end of the document, as in CommonMark.
  if (options.htmlComments && out.includes("<!--")) {
    out = out.replace(/<!--[\s\S]*?(?:-->|$)/g, blank);
  }
  // After code and HTML comments are blanked, so a `%%` shown as code or
  // inside an HTML comment doesn't open a comment.
  return options.obsidianComments ? maskObsidianComments(out) : out;
}

export interface MaskOptions {
  /** Also blank `<!-- ... -->` comments (they render nowhere). */
  htmlComments?: boolean;
  /** Also blank Obsidian `%% ... %%` comment ranges (review comments). */
  obsidianComments?: boolean;
}

function blank(text: string): string {
  return text.replace(/[^\r\n]/g, " ");
}

/**
 * Each line of `content` paired with its code-masked twin: match the regex
 * against `scan`, report from `line`. Both arrays share indices and offsets.
 */
export function maskedLines(
  content: string,
  options: MaskOptions = {},
): Array<{ line: string; scan: string }> {
  const scans = maskMarkdownCode(content, options).split("\n");
  return content.split("\n").map((line, i) => ({ line, scan: scans[i] }));
}

const SENTINEL = "\u03B5\u00C7";

/**
 * Runs a text rewrite over `content` without touching code. Each code range is
 * swapped for an opaque token, `rewrite` runs on the result, and the tokens are
 * swapped back. Tokens (unlike blanking) keep a link such as ``[`x`](a.md)``
 * matchable, because its text is still non-empty and bracket-free.
 */
export function rewriteOutsideCode(
  content: string,
  rewrite: (text: string) => string,
): string {
  if (content.includes(SENTINEL)) return rewrite(content);
  const ranges: CodeRange[] = findCodeRanges(content);
  if (ranges.length === 0) return rewrite(content);
  const saved: string[] = [];
  let masked = "";
  let pos = 0;
  for (const [start, end] of ranges) {
    masked += content.slice(pos, start);
    masked += `${SENTINEL}${saved.length}${SENTINEL}`;
    saved.push(content.slice(start, end));
    pos = end;
  }
  masked += content.slice(pos);
  const restore = new RegExp(`${SENTINEL}(\\d+)${SENTINEL}`, "g");
  return rewrite(masked).replace(restore, (_m, i) => saved[Number(i)]);
}
