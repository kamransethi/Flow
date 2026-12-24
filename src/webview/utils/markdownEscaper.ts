/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * Flow's Markdown text escaper (spec 135, ADR 0005).
 *
 * `@tiptap/markdown` escapes every `\ ` * _ [ ] ~` and HTML-encodes every
 * `& < >` in text, so saving rewrote `snake_case`, `a < b`, `AT&T`, `[x]`,
 * `2 * 3` and `path\to`. This escaper adds a backslash only where the next
 * parse would otherwise read the character as syntax, following the
 * CommonMark rules: emphasis flanking, link and wikilink brackets, tag-like
 * `<`, an `&` that starts a character reference, and line-leading block
 * markers. A reference read from the source is decoded for display and
 * carries the `characterReference` mark with its source form, so the save
 * writes `&lt;` / `&#169;` back exactly as they were read.
 *
 * Text is escaped one *run* at a time: adjacent text nodes with the same marks
 * render with nothing between them, so they are escaped as one string. A
 * neighbour that renders something else (another mark's delimiter, an inline
 * node) is "unknown", and characters next to it are escaped conservatively.
 */

import type { JSONContent } from "@tiptap/core";

/** What renders just before/after the run. `null` = unknown (escape conservatively). */
type Edge = string | null;

export interface EscapeContext {
  /** Character rendered right before the run: `""` block start, `"\n"` after a line break, `null` unknown. */
  prev: Edge;
  /** Character rendered right after the run: `""` block end, `"\n"` a line break, `null` unknown. */
  next: Edge;
  /** The run starts a line where block markers (`#`, `-`, `1.`, `>`) take effect. */
  lineStart: boolean;
  /** The run starts its block (the first line cannot be a setext underline). */
  blockStart: boolean;
  /** The run starts the first paragraph of a list item (`[ ]` would become a task). */
  listItemStart: boolean;
  /** The run is a link label: every bracket is escaped. */
  inLink: boolean;
  /** The run ends a heading: a trailing ` #` would be read as a closing sequence. */
  headingEnd: boolean;
}

const ASCII_PUNCTUATION = /[!-/:-@[-`{-~]/;
const PUNCTUATION = /[\p{P}\p{S}]/u;

const isWhitespace = (c: string): boolean => c === "" || /\s/.test(c);
const isPunctuation = (c: string): boolean => c !== "" && PUNCTUATION.test(c);

/**
 * Escape `text` for Markdown output. Returns the escaped form of
 * `text.slice(from, to)`; decisions use the whole run, so a caller rendering
 * one text node of a longer run passes the run and the node's range.
 */
export function escapeMarkdownText(
  text: string,
  ctx: EscapeContext,
  from = 0,
  to = text.length,
): string {
  const backslash = new Set<number>();
  const len = text.length;
  const charBefore = (i: number): Edge => (i > 0 ? text[i - 1] : ctx.prev);
  const charAfter = (i: number): Edge => (i < len - 1 ? text[i + 1] : ctx.next);

  // Backslash: only where it would itself start an escape or a hard break.
  for (let i = 0; i < len; i++) {
    if (text[i] !== "\\") continue;
    const n = charAfter(i);
    if (n === null || n === "\n" || ASCII_PUNCTUATION.test(n)) backslash.add(i);
  }

  markDelimiterRuns(text, charBefore, charAfter, backslash);
  markBrackets(text, ctx, charAfter, backslash);

  for (let i = 0; i < len; i++) {
    const c = text[i];
    if (c === "`") backslash.add(i);
    else if (c === "&") {
      // A character reference would be decoded on the next parse.
      const rest = text.slice(i);
      if (
        readCharacterReference(rest) ||
        (ctx.next === null && /^&#?[A-Za-z0-9]*$/.test(rest))
      ) {
        backslash.add(i);
      }
    } else if (c === "<") {
      const n = charAfter(i);
      if (n === null || /[A-Za-z/!?]/.test(n)) backslash.add(i);
    }
  }

  markLineStarts(text, ctx, backslash);

  if (ctx.headingEnd) {
    const closing = /(^|[ \t])(#+)[ \t]*$/.exec(text);
    if (closing) backslash.add(closing.index + closing[1].length);
  }

  let out = "";
  for (let i = from; i < to; i++) {
    out += backslash.has(i) ? `\\${text[i]}` : text[i];
  }
  return out;
}

/** `*`, `_` and `~` runs that could open or close emphasis/strikethrough. */
function markDelimiterRuns(
  text: string,
  charBefore: (i: number) => Edge,
  charAfter: (i: number) => Edge,
  out: Set<number>,
): void {
  for (let i = 0; i < text.length;) {
    const c = text[i];
    if (c !== "*" && c !== "_" && c !== "~") {
      i++;
      continue;
    }
    let end = i;
    while (end + 1 < text.length && text[end + 1] === c) end++;
    const prev = charBefore(i);
    const next = charAfter(end);
    let active = prev === null || next === null;
    if (!active && prev !== null && next !== null) {
      const left =
        !isWhitespace(next) &&
        (!isPunctuation(next) || isWhitespace(prev) || isPunctuation(prev));
      const right =
        !isWhitespace(prev) &&
        (!isPunctuation(prev) || isWhitespace(next) || isPunctuation(next));
      active =
        c === "_"
          ? (left && (!right || isPunctuation(prev))) ||
            (right && (!left || isPunctuation(next)))
          : left || right;
    }
    if (active) for (let k = i; k <= end; k++) out.add(k);
    i = end + 1;
  }
}

/** Brackets that could form a link, image, wikilink, footnote or task marker. */
function markBrackets(
  text: string,
  ctx: EscapeContext,
  charAfter: (i: number) => Edge,
  out: Set<number>,
): void {
  const opens: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c !== "[" && c !== "]") continue;
    if (ctx.inLink) {
      out.add(i);
      continue;
    }
    if (c === "[") {
      opens.push(i);
      continue;
    }
    const open = opens.pop();
    if (open === undefined) {
      // The opener may be in an earlier node.
      if (ctx.prev === null) out.add(i);
      continue;
    }
    const after = charAfter(i);
    const linkLike =
      after === null ||
      after === "(" ||
      after === "[" ||
      after === "]" ||
      text[open + 1] === "[" ||
      text[open - 1] === "[" ||
      text[open + 1] === "^" ||
      (after === ":" && isLineStartAt(text, open, ctx));
    if (linkLike) {
      out.add(open);
      out.add(i);
    }
  }
  // An unclosed `[` may be closed by a later node.
  if (ctx.next === null) for (const open of opens) out.add(open);
}

function isLineStartAt(text: string, i: number, ctx: EscapeContext): boolean {
  const lineBegin = text.lastIndexOf("\n", i - 1) + 1;
  if (lineBegin === 0 && !ctx.lineStart) return false;
  return /^ {0,3}$/.test(text.slice(lineBegin, i));
}

/** Line-leading block markers: headings, lists, quotes, fences, rules, setext. */
function markLineStarts(
  text: string,
  ctx: EscapeContext,
  out: Set<number>,
): void {
  let begin = 0;
  for (;;) {
    const nl = text.indexOf("\n", begin);
    const isFirst = begin === 0;
    if (!isFirst || ctx.lineStart) {
      const line = text.slice(begin, nl === -1 ? undefined : nl);
      for (const at of markLineStart(
        line,
        isFirst && ctx.blockStart,
        isFirst && ctx.listItemStart,
      )) {
        out.add(begin + at);
      }
    }
    if (nl === -1) break;
    begin = nl + 1;
  }
}

/** Offsets in `line` of the characters to escape. */
function markLineStart(
  line: string,
  blockStart: boolean,
  listItemStart: boolean,
): number[] {
  const indent = /^ {0,3}/.exec(line)?.[0].length ?? 0;
  const rest = line.slice(indent);
  const patterns: RegExp[] = [
    /^#{1,6}(?=[ \t]|$)/, // ATX heading
    /^[-+*](?=[ \t]|$)/, // bullet
    /^>/, // blockquote
    /^(?:~{3,}|`{3,})/, // code fence
    /^([-*_])(?:[ \t]*\1){2,}[ \t]*$/, // thematic break
  ];
  if (patterns.some((p) => p.test(rest))) return [indent];
  const ordered = /^\d{1,9}([.)])(?=[ \t]|$)/.exec(rest);
  if (ordered) return [indent + ordered[0].length - 1];
  if (!blockStart && /^(?:=+|-+)[ \t]*$/.test(rest)) return [indent];
  // Task marker: escaped as `\[x\]`, the form earlier saves wrote.
  if (listItemStart && /^\[[ xX]\](?=[ \t]|$)/.test(rest)) {
    return [indent, indent + 2];
  }
  if (/^\[[^\]]*\]:/.test(rest)) return [indent]; // link reference definition
  return [];
}

// ── Install into @tiptap/markdown ────────────────────────────────────────────

/** The `MarkdownManager` members the escaper replaces or reads. */
interface EscaperHost {
  codeTypes?: Set<string>;
  encodeTextForMarkdown(
    text: string,
    node: JSONContent,
    parentNode?: JSONContent,
  ): string;
  renderNodeToMarkdown(
    node: JSONContent,
    parentNode?: JSONContent,
    ...rest: unknown[]
  ): string;
}

const INSTALLED = Symbol.for("flow.markdownEscaper.installed");
const ancestorStacks = new WeakMap<object, JSONContent[]>();

/** Marks that render delimiters; the character-reference mark renders none. */
const syntaxMarks = (n: JSONContent) =>
  (n.marks ?? []).filter((m) => m.type !== CHARACTER_REFERENCE_MARK);
const markKey = (n: JSONContent): string =>
  JSON.stringify(syntaxMarks(n).map((m) => [m.type, m.attrs ?? null]));
/** What a text node renders as: its reference source form, or its text. */
const renderedText = (n: JSONContent): string => {
  const raw = characterReferenceRaw(n);
  const text = n.text ?? "";
  return (raw !== undefined && renderCharacterReference(text, raw)) || text;
};
const isText = (n: JSONContent | undefined): n is JSONContent =>
  n?.type === "text";
const isBreak = (n: JSONContent | undefined): boolean =>
  n?.type === "hardBreak" || n?.type === "hard_break";

/** Build the context for `node`, one text child of `parent`, and its run. */
export function escapeContextFor(
  node: JSONContent,
  parent: JSONContent | undefined,
  ancestors: readonly JSONContent[],
): { ctx: EscapeContext; run: string; from: number; to: number } {
  const own = node.text ?? "";
  const siblings = parent?.content ?? [];
  const index = siblings.indexOf(node);
  if (index < 0) {
    return {
      ctx: {
        prev: null,
        next: null,
        lineStart: false,
        blockStart: false,
        listItemStart: false,
        inLink: false,
        headingEnd: false,
      },
      run: own,
      from: 0,
      to: own.length,
    };
  }
  const key = markKey(node);
  let first = index;
  while (isText(siblings[first - 1]) && markKey(siblings[first - 1]) === key)
    first--;
  let last = index;
  while (isText(siblings[last + 1]) && markKey(siblings[last + 1]) === key)
    last++;
  const textOf = (i: number) => renderedText(siblings[i]);
  let from = 0;
  for (let i = first; i < index; i++) from += textOf(i).length;
  let run = "";
  for (let i = first; i <= last; i++) run += textOf(i);

  const hasMarks = syntaxMarks(node).length > 0;
  const before = siblings[first - 1];
  const after = siblings[last + 1];
  const startsLine = first === 0 || isBreak(before);
  const endsBlock = last === siblings.length - 1;
  const prev: Edge = hasMarks
    ? null
    : first === 0
      ? ""
      : isBreak(before)
        ? "\n"
        : null;
  const next: Edge = hasMarks
    ? null
    : endsBlock
      ? ""
      : isBreak(after)
        ? "\n"
        : null;

  const parentAt = parent ? ancestors.lastIndexOf(parent) : -1;
  const grandparent = parentAt > 0 ? ancestors[parentAt - 1] : undefined;
  const inTableCell = ancestors.some(
    (a) => a.type === "tableCell" || a.type === "tableHeader",
  );
  const blockMarkers = parent?.type === "paragraph" && !inTableCell;

  return {
    ctx: {
      prev,
      next,
      lineStart: blockMarkers && startsLine,
      blockStart: first === 0,
      listItemStart:
        blockMarkers &&
        first === 0 &&
        grandparent?.type === "listItem" &&
        grandparent.content?.[0] === parent,
      inLink: (node.marks ?? []).some((m) => m.type === "link"),
      headingEnd: parent?.type === "heading" && endsBlock,
    },
    run,
    from,
    to: from + renderedText(node).length,
  };
}

/**
 * Replace `MarkdownManager`'s text encoding with the minimal escaper. Patches
 * the prototype once, so every manager (the editor's, copy-as-Markdown, tests
 * that build one from the production extensions) serializes the same way.
 */
export function installMinimalMarkdownEscaper(
  prototype: object | undefined,
): void {
  if (!prototype) return;
  const host = prototype as EscaperHost & { [INSTALLED]?: boolean };
  if (host[INSTALLED]) return;
  host[INSTALLED] = true;

  const renderNode = host.renderNodeToMarkdown;
  host.renderNodeToMarkdown = function (
    this: EscaperHost,
    node: JSONContent,
    parentNode?: JSONContent,
    ...rest: unknown[]
  ): string {
    let stack = ancestorStacks.get(this);
    if (!stack) {
      stack = [];
      ancestorStacks.set(this, stack);
    }
    stack.push(node);
    try {
      return renderNode.call(this, node, parentNode, ...rest);
    } finally {
      stack.pop();
    }
  };

  host.encodeTextForMarkdown = function (
    this: EscaperHost,
    text: string,
    node: JSONContent,
    parentNode?: JSONContent,
  ): string {
    const codeTypes = this.codeTypes ?? new Set<string>();
    const inCode =
      (parentNode?.type != null && codeTypes.has(parentNode.type)) ||
      (node.marks ?? []).some((m) =>
        codeTypes.has(typeof m === "string" ? m : m.type),
      );
    if (inCode) return text;
    const raw = characterReferenceRaw(node);
    if (raw !== undefined) {
      const source = renderCharacterReference(text, raw);
      if (source !== null) return source;
    }
    const stack = (ancestorStacks.get(this) ?? []).filter((n) => n !== node);
    // `text` can differ from node.text (callers pass a trimmed slice); escape
    // it on its own in that case.
    if (text !== (node.text ?? "")) {
      return escapeMarkdownText(
        text,
        escapeContextFor({ ...node, text }, undefined, stack).ctx,
      );
    }
    const { ctx, run, from, to } = escapeContextFor(node, parentNode, stack);
    return escapeMarkdownText(run, ctx, from, to);
  };
}

// ── Character references ─────────────────────────────────────────────────────

/** Name of the mark that records how a character reference was written. */
export const CHARACTER_REFERENCE_MARK = "characterReference";

/** `&name;`, `&#123;` or `&#x1F;` at the start of a string. */
const REFERENCE_AT_START =
  /^&(?:#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[A-Za-z][A-Za-z0-9]{1,31});/;

/** Decoded text per reference source form; null = not a valid reference. */
const decodeCache = new Map<string, string | null>();

function decodeNumeric(digits: string, radix: number): string {
  const code = Number.parseInt(digits, radix);
  // CommonMark: invalid code points and NUL become U+FFFD.
  if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
    return "\ufffd";
  }
  return String.fromCodePoint(code);
}

function decodeNamed(raw: string): string | null {
  if (typeof document === "undefined") {
    const basic: Record<string, string> = {
      "&amp;": "&",
      "&lt;": "<",
      "&gt;": ">",
      "&quot;": '"',
    };
    return basic[raw] ?? null;
  }
  const area = document.createElement("textarea");
  area.innerHTML = raw;
  const value = area.value;
  // An unknown name stays as written; a legacy prefix (`&copyx;`) decodes
  // to more than the 1-2 code points every HTML5 entity maps to.
  if (value === raw || [...value].length > 2) return null;
  return value;
}

/**
 * The text a character reference at the start of `src` stands for, by the
 * HTML5 entity list CommonMark uses, with its source length. Null when `src`
 * does not start with a valid reference.
 */
export function readCharacterReference(
  src: string,
): { raw: string; text: string } | null {
  const match = REFERENCE_AT_START.exec(src);
  if (!match) return null;
  const raw = match[0];
  let text = decodeCache.get(raw);
  if (text === undefined) {
    if (raw[1] !== "#") text = decodeNamed(raw);
    else if (raw[2] === "x" || raw[2] === "X")
      text = decodeNumeric(raw.slice(3, -1), 16);
    else text = decodeNumeric(raw.slice(2, -1), 10);
    decodeCache.set(raw, text);
  }
  return text === null ? null : { raw, text };
}

/**
 * Markdown for a text node carrying the character-reference mark: the source
 * form once per repetition of the decoded text (ProseMirror merges `&lt;&lt;`
 * into one node). Null when the text was edited away from the reference.
 */
export function renderCharacterReference(
  text: string,
  raw: unknown,
): string | null {
  if (typeof raw !== "string") return null;
  const ref = readCharacterReference(raw);
  if (!ref || ref.raw !== raw || ref.text.length === 0) return null;
  if (text.length === 0 || text.length % ref.text.length !== 0) return null;
  if (ref.text.repeat(text.length / ref.text.length) !== text) return null;
  return raw.repeat(text.length / ref.text.length);
}

/** The `raw` attribute of `node`'s character-reference mark, if any. */
export function characterReferenceRaw(node: JSONContent): unknown {
  return (node.marks ?? []).find((m) => m.type === CHARACTER_REFERENCE_MARK)
    ?.attrs?.raw;
}
