/**
 * Markdown chunker for the semantic index (spec 165). Splits at ATX headings
 * (breadcrumb "A > B > C"), then packs blank-line-separated paragraphs up to
 * `MAX_CHUNK_CHARS`. A fenced code block stays whole unless it alone is over
 * the cap. Offsets are UTF-16 indexes into the original content, so
 * `content.slice(start, end)` is the chunk's source. Bump `CHUNKER_VERSION`
 * whenever the output for the same input changes: stored indexes rebuild.
 */

import { maskObsidianComments } from "../../shared/reviewComments";

export const CHUNKER_VERSION = 2;

export interface MarkdownChunk {
  headerPath: string;
  start: number;
  end: number;
  /** What gets embedded: the breadcrumb, a blank line, then the chunk body. */
  text: string;
}

const MAX_CHUNK_CHARS = 1000;
const HEADING_RE = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;
const FENCE_RE = /^ {0,3}(`{3,}|~{3,})/;

interface Line {
  start: number;
  /** End of the line's text, before the newline. */
  end: number;
  text: string;
}

interface Span {
  start: number;
  end: number;
}

function splitLines(content: string, from: number): Line[] {
  const lines: Line[] = [];
  let pos = from;
  while (pos < content.length) {
    const nl = content.indexOf("\n", pos);
    const next = nl === -1 ? content.length : nl + 1;
    let end = nl === -1 ? content.length : nl;
    if (end > pos && content[end - 1] === "\r") end--;
    lines.push({ start: pos, end, text: content.slice(pos, end) });
    pos = next;
  }
  return lines;
}

/** Offset of the first character after YAML front matter, or 0. */
function frontMatterEnd(content: string): number {
  const first = /^---[ \t]*\r?\n/.exec(content);
  if (!first) return 0;
  const close = /^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/m;
  const rest = content.slice(first[0].length);
  const m = close.exec(rest);
  if (!m) return 0;
  return first[0].length + m.index + m[0].length;
}

function headingTitle(raw: string | undefined): string {
  return (raw ?? "")
    .replace(/[ \t]+#+[ \t]*$/, "")
    .replace(/^#+$/, "")
    .trim();
}

/** Split a span longer than the cap, preferring line breaks. */
function hardSplit(content: string, span: Span): Span[] {
  const out: Span[] = [];
  let start = span.start;
  while (span.end - start > MAX_CHUNK_CHARS) {
    let cut = start + MAX_CHUNK_CHARS;
    const nl = content.lastIndexOf("\n", cut - 1);
    if (nl > start + MAX_CHUNK_CHARS / 2) cut = nl + 1;
    out.push({ start, end: cut });
    start = cut;
  }
  out.push({ start, end: span.end });
  return out;
}

/** Paragraph blocks of a section's lines; a fence keeps its blank lines. */
function blocksOf(lines: Line[]): Span[] {
  const blocks: Span[] = [];
  let cur: Span | null = null;
  let fence: string | null = null;
  for (const line of lines) {
    const fm = FENCE_RE.exec(line.text);
    if (fence) {
      if (cur) cur.end = line.end;
      if (fm && fm[1][0] === fence[0] && fm[1].length >= fence.length)
        fence = null;
      continue;
    }
    if (fm) fence = fm[1];
    if (line.text.trim() === "") {
      if (cur) blocks.push(cur);
      cur = null;
      continue;
    }
    if (cur) cur.end = line.end;
    else cur = { start: line.start, end: line.end };
  }
  if (cur) blocks.push(cur);
  return blocks;
}

function packBlocks(content: string, blocks: Span[]): Span[] {
  const out: Span[] = [];
  let cur: Span | null = null;
  for (const block of blocks) {
    if (block.end - block.start > MAX_CHUNK_CHARS) {
      if (cur) out.push(cur);
      cur = null;
      out.push(...hardSplit(content, block));
      continue;
    }
    if (cur && block.end - cur.start <= MAX_CHUNK_CHARS) {
      cur.end = block.end;
    } else {
      if (cur) out.push(cur);
      cur = { ...block };
    }
  }
  if (cur) out.push(cur);
  return out;
}

export function chunkMarkdown(rawContent: string): MarkdownChunk[] {
  const content = maskObsidianComments(rawContent);
  const lines = splitLines(content, frontMatterEnd(content));
  const sections: Array<{ headerPath: string; lines: Line[] }> = [];
  const stack: Array<{ level: number; title: string }> = [];
  let current: { headerPath: string; lines: Line[] } = {
    headerPath: "",
    lines: [],
  };
  let fence: string | null = null;

  for (const line of lines) {
    const fm = FENCE_RE.exec(line.text);
    if (fence) {
      if (fm && fm[1][0] === fence[0] && fm[1].length >= fence.length)
        fence = null;
      current.lines.push(line);
      continue;
    }
    if (fm) {
      fence = fm[1];
      current.lines.push(line);
      continue;
    }
    const hm = HEADING_RE.exec(line.text);
    if (!hm) {
      current.lines.push(line);
      continue;
    }
    sections.push(current);
    const level = hm[1].length;
    while (stack.length > 0 && stack[stack.length - 1].level >= level)
      stack.pop();
    stack.push({ level, title: headingTitle(hm[2]) });
    const headerPath = stack
      .map((s) => s.title)
      .filter(Boolean)
      .join(" > ");
    current = { headerPath, lines: [] };
  }
  sections.push(current);

  const chunks: MarkdownChunk[] = [];
  for (const section of sections) {
    for (const span of packBlocks(content, blocksOf(section.lines))) {
      const body = content.slice(span.start, span.end);
      if (body.trim() === "") continue;
      chunks.push({
        headerPath: section.headerPath,
        start: span.start,
        end: span.end,
        text: section.headerPath ? `${section.headerPath}\n\n${body}` : body,
      });
    }
  }
  return chunks;
}
