/**
 * Obsidian-style review comments in Markdown source.
 *
 * The one pure implementation of the grammar, classification, masking and
 * canonical write form (spec 203, assessment.md § 3-5). No vscode, no DOM.
 * Used by the webview nodes, the graph indexer, the linter, search, the
 * `flow_list_review_comments` tool, the CLI and the copy-prompt command.
 */

import { findCodeRanges, type CodeRange } from "./markdownCodeRanges";

export type ObsidianCommentKind = "inline" | "block";

export interface ObsidianComment {
  kind: ObsidianCommentKind;
  /** Offset of the opening `%%`. */
  start: number;
  /** Offset just after the closing `%%`. */
  end: number;
  /** 1-based first line. */
  line: number;
  /** Exact source text of the annotation. */
  raw: string;
  /** Body between the delimiters, verbatim. */
  body: string;
  /** Review author, or null for a plain (non-review) comment. */
  author: string | null;
  /** Review text, or null for a plain (non-review) comment. */
  text: string | null;
}

export interface ReviewComment extends ObsidianComment {
  author: string;
  text: string;
}

const BLOCK_DELIM_LINE = /^%%[ \t]*$/;
const MAX_AUTHOR = 80;
const MAX_TEXT = 2000;

function frontmatterEnd(lines: string[]): number {
  if (lines.length === 0 || lines[0].trimEnd() !== "---") return 0;
  for (let i = 1; i < lines.length; i++) {
    const t = lines[i].trimEnd();
    if (t === "---" || t === "...") return i + 1;
  }
  return 0;
}

function withinRanges(pos: number, ranges: readonly CodeRange[]): boolean {
  for (const [start, end] of ranges) {
    if (pos >= start && pos < end) return true;
  }
  return false;
}

function isReviewAuthor(author: string): boolean {
  return (
    author.length > 0 && author.length <= MAX_AUTHOR && !/[:\r\n]/.test(author)
  );
}

function classifyInline(body: string): { author: string; text: string } | null {
  const trimmed = body.trim();
  const colon = trimmed.indexOf(":");
  if (colon === -1) return null;
  const author = trimmed.slice(0, colon).trim();
  const text = trimmed.slice(colon + 1).trim();
  if (!isReviewAuthor(author) || !text) return null;
  return { author, text };
}

function classifyBlock(body: string): { author: string; text: string } | null {
  const lines = body.split("\n");
  const first = lines[0].trim();
  const colon = first.indexOf(":");
  if (colon === -1) return null;
  const author = first.slice(0, colon).trim();
  if (!isReviewAuthor(author)) return null;
  const text = [first.slice(colon + 1), ...lines.slice(1)].join("\n").trim();
  if (!text) return null;
  return { author, text };
}

/**
 * Every Obsidian comment in `content` (review and plain), in document order.
 * Frontmatter, fenced code and inline code are excluded.
 */
export function parseObsidianComments(
  content: string,
  codeRanges: readonly CodeRange[] = findCodeRanges(content),
): ObsidianComment[] {
  if (!content.includes("%%")) return [];
  const lines = content.split("\n");
  const fmEnd = frontmatterEnd(lines);
  const comments: ObsidianComment[] = [];
  const lineStarts: number[] = [];
  let offset = 0;
  for (const raw of lines) {
    lineStarts.push(offset);
    offset += raw.length + 1;
  }

  for (let i = fmEnd; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
    const lineStart = lineStarts[i];
    if (withinRanges(lineStart, codeRanges)) continue;

    // G4: block comment, only at column 0.
    if (BLOCK_DELIM_LINE.test(line)) {
      let close = -1;
      for (let j = i + 1; j < lines.length; j++) {
        const candidate = lines[j];
        const clean = candidate.endsWith("\r")
          ? candidate.slice(0, -1)
          : candidate;
        if (BLOCK_DELIM_LINE.test(clean)) {
          close = j;
          break;
        }
      }
      if (close !== -1) {
        const closeRaw = lines[close];
        const closeLine = closeRaw.endsWith("\r")
          ? closeRaw.slice(0, -1)
          : closeRaw;
        const closeStart = lineStarts[close];
        const end = closeStart + closeLine.length;
        const raw = content.slice(lineStart, end);
        const bodyLines = lines.slice(i + 1, close);
        const body = bodyLines
          .map((l) => (l.endsWith("\r") ? l.slice(0, -1) : l))
          .join("\n");
        const classified = classifyBlock(body);
        comments.push({
          kind: "block",
          start: lineStart,
          end,
          line: i + 1,
          raw,
          body,
          author: classified?.author ?? null,
          text: classified?.text ?? null,
        });
        i = close;
        continue;
      }
    }

    // G3/G7: inline comments on one line, left to right.
    let pos = 0;
    while (pos < line.length) {
      const openPct = line.indexOf("%", pos);
      if (openPct === -1) break;
      let run = 0;
      while (line[openPct + run] === "%") run++;
      if (run !== 2) {
        pos = openPct + run;
        continue;
      }
      if (withinRanges(lineStart + openPct, codeRanges)) {
        pos = openPct + 2;
        continue;
      }
      let closePct = -1;
      let scan = openPct + 2;
      while (scan < line.length) {
        const p = line.indexOf("%", scan);
        if (p === -1) break;
        let r = 0;
        while (line[p + r] === "%") r++;
        if (r === 2 && !withinRanges(lineStart + p, codeRanges)) {
          closePct = p;
          break;
        }
        scan = p + r;
      }
      if (closePct === -1) {
        pos = openPct + 2;
        continue;
      }
      const raw = line.slice(openPct, closePct + 2);
      const body = line.slice(openPct + 2, closePct);
      const standalone = line.trim() === raw;
      const classified = classifyInline(body);
      comments.push({
        kind: standalone ? "block" : "inline",
        start: lineStart + openPct,
        end: lineStart + closePct + 2,
        line: i + 1,
        raw,
        body,
        author: classified?.author ?? null,
        text: classified?.text ?? null,
      });
      pos = closePct + 2;
    }
  }
  return comments;
}

/** Every review comment in `content` (plain Obsidian comments excluded). */
export function listReviewComments(content: string): ReviewComment[] {
  return parseObsidianComments(content).filter(
    (c): c is ReviewComment => c.author !== null && c.text !== null,
  );
}

/** Same-length blanks over every comment range, preserving CR and LF. */
export function maskObsidianComments(content: string): string {
  if (!content.includes("%%")) return content;
  const comments = parseObsidianComments(content);
  if (comments.length === 0) return content;
  let out = "";
  let pos = 0;
  for (const comment of comments) {
    out += content.slice(pos, comment.start);
    out += content.slice(comment.start, comment.end).replace(/[^\r\n]/g, " ");
    pos = comment.end;
  }
  out += content.slice(pos);
  return out;
}

/** Remove every comment range while keeping line breaks. */
export function stripObsidianComments(content: string): string {
  if (!content.includes("%%")) return content;
  const comments = parseObsidianComments(content);
  if (comments.length === 0) return content;
  let out = "";
  let pos = 0;
  for (const comment of comments) {
    out += content.slice(pos, comment.start);
    out += content.slice(comment.start, comment.end).replace(/[^\r\n]/g, "");
    pos = comment.end;
  }
  out += content.slice(pos);
  return out;
}

// ── Canonical form and validation ──────────────────────────────────────

export type ReviewCommentField = "author" | "text";

export class ReviewCommentValidationError extends Error {
  readonly field: ReviewCommentField;
  constructor(field: ReviewCommentField, message: string) {
    super(message);
    this.name = "ReviewCommentValidationError";
    this.field = field;
  }
}

/** Dialog-safe validation messages; empty map means valid. */
export function validateReviewComment(
  authorRaw: string,
  textRaw: string,
): Partial<Record<ReviewCommentField, string>> {
  const errors: Partial<Record<ReviewCommentField, string>> = {};
  const author = authorRaw.trim();
  const text = textRaw.trim();
  if (!author) errors.author = "Author is required.";
  else if (/[\r\n]/.test(author))
    errors.author = "Author cannot contain a line break.";
  else if (author.includes(":"))
    errors.author = "Author cannot contain a colon.";
  else if (author.includes("%%")) errors.author = "Author cannot contain %%.";
  else if (author.length > MAX_AUTHOR)
    errors.author = `Author must be ${MAX_AUTHOR} characters or fewer.`;

  if (!text) errors.text = "Comment is required.";
  else if (/[\r\n]/.test(text))
    errors.text = "Comment cannot contain a line break.";
  else if (text.includes("%%")) errors.text = "Comment cannot contain %%.";
  else if (text.length > MAX_TEXT)
    errors.text = `Comment must be ${MAX_TEXT} characters or fewer.`;
  return errors;
}

/** Canonical single-line form `%% Author: text %%`; throws a typed error. */
export function formatReviewComment(
  authorRaw: string,
  textRaw: string,
): string {
  const errors = validateReviewComment(authorRaw, textRaw);
  if (errors.author) {
    throw new ReviewCommentValidationError("author", errors.author);
  }
  if (errors.text) {
    throw new ReviewCommentValidationError("text", errors.text);
  }
  return `%% ${authorRaw.trim()}: ${textRaw.trim()} %%`;
}

// ── Handoff prompt ─────────────────────────────────────────────────────

/** The fixed provider-neutral prompt copied by Copy agent prompt. */
export function buildReviewHandoffPrompt(vaultRelativePath: string): string {
  const path = vaultRelativePath;
  return `Action the review comments in "${path}".

Review comments are Markdown annotations of the form %% Author: comment %%
inside this document. List them first: call flow_list_review_comments with
doc "${path}", or run \`flow comments ${path}\`
in the workspace, or read the file. Then work through every comment:

- Edit the document so the comment's request is done.
- Delete a comment only when its request is fully addressed: remove the
  whole %% ... %% annotation and nothing else around it.
- Leave any comment you cannot fully address in place and explain why.
- Never edit code fences, and never touch an \`%% ofk 1\` marker: those are
  diagram sources, not comments.

Report each comment id (R1, R2, ...) with what you changed or why it stays.`;
}
