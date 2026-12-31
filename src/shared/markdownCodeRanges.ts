/**
 * Code-awareness for raw Markdown text: fenced blocks (``` and ~~~, with the
 * CommonMark length rule) and inline code spans. Text written as code is
 * documentation, not a link, tag or heading, so anything that scans or
 * rewrites Markdown source with regexes must leave it alone.
 *
 * Not handled: indented (4-space) code blocks, which can't be told apart from
 * list continuation without a full parser.
 *
 * Split from markdownCode.ts so reviewComments.ts can import code ranges
 * without a cycle (markdownCode.ts imports reviewComments.ts to mask comments).
 *
 * Pure, no `vscode`; usable from the host, the MCP server and the webview.
 */

export type CodeRange = readonly [start: number, end: number];

/** A backtick fence longer than any backtick run in `code` (at least three). */
export function markdownFenceFor(code: string): string {
  const longestRun = Math.max(
    0,
    ...Array.from(code.matchAll(/`+/g), (match) => match[0].length),
  );
  return "`".repeat(Math.max(3, longestRun + 1));
}

const FENCE_RE = /^(?:[ \t]*>)*[ \t]*(`{3,}|~{3,})(.*)$/;

/** Inline code spans in one line, as [start, end) offsets into `line`. */
function inlineCodeRanges(line: string, base: number, out: CodeRange[]): void {
  let i = line.indexOf("`");
  while (i !== -1) {
    if (i > 0 && line[i - 1] === "\\") {
      i = line.indexOf("`", i + 1);
      continue;
    }
    let n = 0;
    while (line[i + n] === "`") n++;
    let close = -1;
    let k = i + n;
    while (k < line.length) {
      const p = line.indexOf("`", k);
      if (p === -1) break;
      let m = 0;
      while (line[p + m] === "`") m++;
      if (m === n) {
        close = p;
        break;
      }
      k = p + m;
    }
    if (close === -1) {
      // An unmatched run is literal text; skip past it.
      i = line.indexOf("`", i + n);
      continue;
    }
    out.push([base + i, base + close + n]);
    i = line.indexOf("`", close + n);
  }
}

type FenceLineKind = "open" | "close" | "inside" | "outside";

/**
 * Walks `content` line by line (CR stripped), classifying each line against
 * the CommonMark fence rule. `info` is the opening fence's info string.
 * Returns true when a fence is still open at the end.
 */
function walkFenceLines(
  content: string,
  visit: (
    line: string,
    offset: number,
    index: number,
    kind: FenceLineKind,
    info: string,
  ) => void,
): boolean {
  let fence: { char: string; length: number } | null = null;
  let offset = 0;
  let index = 0;
  while (offset <= content.length) {
    const nl = content.indexOf("\n", offset);
    const lineEnd = nl === -1 ? content.length : nl;
    const raw = content.slice(offset, lineEnd);
    const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    const m = FENCE_RE.exec(line);
    if (fence) {
      const closes =
        m &&
        m[1][0] === fence.char &&
        m[1].length >= fence.length &&
        m[2].trim() === "";
      if (closes) fence = null;
      visit(line, offset, index, closes ? "close" : "inside", "");
    } else if (m && !(m[1][0] === "`" && m[2].includes("`"))) {
      fence = { char: m[1][0], length: m[1].length };
      visit(line, offset, index, "open", m[2]);
    } else {
      visit(line, offset, index, "outside", "");
    }
    if (nl === -1) break;
    offset = nl + 1;
    index++;
  }
  return fence !== null;
}

/**
 * Every code range in `content`, in order and non-overlapping. A fenced block
 * covers the fence lines and the body (not the trailing newline); an unclosed
 * fence runs to the end of the document, as in CommonMark.
 */
export function findCodeRanges(content: string): CodeRange[] {
  const ranges: CodeRange[] = [];
  let start = 0;
  const unclosed = walkFenceLines(content, (line, offset, _i, kind) => {
    if (kind === "open") start = offset;
    else if (kind === "close") ranges.push([start, offset + line.length]);
    else if (kind === "outside") inlineCodeRanges(line, offset, ranges);
  });
  if (unclosed) ranges.push([start, content.length]);
  return ranges;
}

/** One boolean per line: true for every line inside a fenced code block. */
export function fencedLineMask(content: string): boolean[] {
  const mask: boolean[] = [];
  walkFenceLines(content, (_line, _offset, index, kind) => {
    mask[index] = kind !== "outside";
  });
  return mask;
}

export interface FencedBlock {
  /** First word of the info string, lowercased; "" when there is none. */
  lang: string;
  /** The whole info string, trimmed, as written (e.g. `ofk view="Shop"`). */
  info: string;
  /** 0-based line of the opening fence. */
  openLine: number;
  /** 0-based line of the body's first line. */
  bodyStartLine: number;
  /** Body lines joined with "\n" (CR stripped). */
  body: string;
}

export interface FencedBlockRange extends FencedBlock {
  /** Character offset just after the opening fence line (body start). */
  bodyStartOffset: number;
  /** Character offset where the body ends (closing fence line start, or EOF). */
  bodyEndOffset: number;
  /** True when a closing fence line ended the block. */
  closed: boolean;
}

function nextLineOffset(content: string, lineOffset: number): number {
  const nl = content.indexOf("\n", lineOffset);
  return nl === -1 ? content.length : nl + 1;
}

/** Every fenced code block with body offsets, in order. */
export function findFencedBlockRanges(content: string): FencedBlockRange[] {
  const blocks: FencedBlockRange[] = [];
  let current:
    | (Omit<FencedBlockRange, "body" | "closed" | "bodyEndOffset"> & {
        lines: string[];
      })
    | null = null;
  const finish = (bodyEndOffset: number, closed: boolean) => {
    if (!current) return;
    const { lines, ...rest } = current;
    blocks.push({
      ...rest,
      body: lines.join("\n"),
      bodyEndOffset,
      closed,
    });
    current = null;
  };
  const unclosed = walkFenceLines(
    content,
    (line, offset, index, kind, info) => {
      if (kind === "open") {
        current = {
          lang: (info.trim().split(/\s+/)[0] ?? "").toLowerCase(),
          info: info.trim(),
          openLine: index,
          bodyStartLine: index + 1,
          bodyStartOffset: nextLineOffset(content, offset),
          lines: [],
        };
      } else if (kind === "inside") current?.lines.push(line);
      else if (kind === "close") finish(offset, true);
    },
  );
  if (unclosed && current) {
    // A trailing newline leaves an empty last "line" that isn't body text.
    const open = current as { lines: string[] } | null;
    if (open && open.lines.at(-1) === "" && content.endsWith("\n"))
      open.lines.pop();
    finish(content.length, false);
  }
  return blocks;
}

/** Every fenced code block, in order; an unclosed fence runs to the end. */
export function findFencedBlocks(content: string): FencedBlock[] {
  return findFencedBlockRanges(content).map(
    ({ lang, info, openLine, bodyStartLine, body }) => ({
      lang,
      info,
      openLine,
      bodyStartLine,
      body,
    }),
  );
}

function normalizeFenceBody(body: string): string {
  return body.replace(/\r\n?/g, "\n");
}

/**
 * Locate the fence a note editor opened, guarded by the original body.
 * `ordinal` is the 1-based index among fences of `lang` when the editor
 * opened. With an ordinal the same ordinal must still hold the original body
 * (never guess another block); without one the body must match exactly one
 * fence. Missing, changed or ambiguous targets refuse the edit.
 */
export function findFenceForEdit(
  content: string,
  lang: string,
  originalBody: string,
  ordinal?: number,
): FencedBlockRange | null {
  const wanted = normalizeFenceBody(originalBody);
  const blocks = findFencedBlockRanges(content).filter(
    (block) => block.lang === lang.toLowerCase(),
  );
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
