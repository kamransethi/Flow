/**
 * Spec 158 / ADR 0014: the HTML outline model, extension host only.
 *
 * `parseHtmlOutline` parses with htmlparser2 (through `cheerio/slim`, which
 * records each node's source indices) and lists every visible text node as a
 * segment: its source range, its decoded display text and the source "units"
 * (one character, one entity reference or one whitespace run) that produce
 * that text. `applyTextEdits` turns a field edit into one source replacement
 * that covers only the units between the common prefix and suffix of the old
 * and new text, so untouched entities, whitespace and every byte outside the
 * edited text stay exactly as written (the same idea as ADR 0005's splice).
 */
import { load } from "cheerio/slim";
import type {
  HtmlOutline,
  HtmlOutlineBlock,
  HtmlOutlineEdit,
  HtmlOutlineGroup,
  HtmlOutlineGroupKind,
} from "../shared/htmlOutline";

/** The slice of a domhandler node the model reads. */
interface HNode {
  type: string;
  name?: string;
  attribs?: Record<string, string>;
  children?: HNode[];
  parent: HNode | null;
  data?: string;
  startIndex: number | null;
  endIndex: number | null;
}

/** One source unit of a text node: a character, an entity or a whitespace run. */
interface Unit {
  start: number;
  end: number;
  display: string;
}

export interface HtmlSegment {
  id: number;
  /** Source range of the whole text node, end exclusive. */
  start: number;
  end: number;
  display: string;
  multiline: boolean;
  units: Unit[];
  /** `units[first..last]` produce `display`; the rest is hidden whitespace. */
  first: number;
  last: number;
  /** Offset just after the parent element's tag name, for preview attributes. */
  parentNameEnd: number;
}

export interface ParsedHtmlOutline {
  segments: HtmlSegment[];
  outline: HtmlOutline;
  /** Group elements: offset after the tag name → group index (preview only). */
  groupElements: Array<{ nameEnd: number; anchor: number }>;
  /** `<script` tags: offset after the name, and whether the source is local. */
  scripts: Array<{ nameEnd: number; local: boolean }>;
  /** Offset after the doctype, where the preview prelude goes (0 if none). */
  preludeAt: number;
}

export type ApplyResult =
  | {
      ok: true;
      replacements: Array<{ start: number; end: number; text: string }>;
    }
  | { ok: false; id: number; reason: string };

const SKIP = new Set([
  "script",
  "style",
  "template",
  "noscript",
  "textarea",
  "iframe",
  "object",
  "xmp",
  "plaintext",
]);
const PRE_LIKE = new Set(["pre", "listing"]);
const INLINE = new Set([
  "a",
  "abbr",
  "b",
  "bdi",
  "bdo",
  "big",
  "cite",
  "code",
  "data",
  "del",
  "dfn",
  "em",
  "font",
  "i",
  "ins",
  "kbd",
  "mark",
  "q",
  "s",
  "samp",
  "small",
  "span",
  "strong",
  "sub",
  "sup",
  "time",
  "tt",
  "u",
  "var",
  "tspan",
]);
const FRIENDLY: Record<string, string> = {
  h1: "Heading 1",
  h2: "Heading 2",
  h3: "Heading 3",
  h4: "Heading 4",
  h5: "Heading 5",
  h6: "Heading 6",
  p: "Paragraph",
  li: "List item",
  td: "Cell",
  th: "Header cell",
  caption: "Table caption",
  title: "Page title",
  figcaption: "Caption",
  blockquote: "Quote",
  button: "Button",
  label: "Label",
  option: "Option",
  summary: "Summary",
  legend: "Legend",
  dt: "Term",
  dd: "Definition",
  pre: "Preformatted",
  footer: "Footer",
  header: "Header",
  nav: "Navigation",
  text: "Diagram text",
  tspan: "Diagram text",
  a: "Link",
  em: "Emphasis",
  i: "Emphasis",
  strong: "Bold",
  b: "Bold",
  code: "Code",
  span: "Span",
  small: "Small",
  mark: "Highlight",
  sup: "Superscript",
  sub: "Subscript",
  u: "Underline",
  s: "Strikethrough",
  q: "Quotation",
};
const HEADING = /^h[1-6]$/;
const ENTITY = /&(?:#[0-9]+|#[xX][0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]*);?/y;
const WS = /[ \t\n\r\f]+/y;
const TAG_NAME = /<([A-Za-z][^\s/>]*)/y;
const TITLE_MAX = 80;

const entityCache = new Map<string, string>();
function decodeEntity(ref: string): string {
  let value = entityCache.get(ref);
  if (value === undefined) {
    value = load(`<p>${ref}</p>`, {}, false)("p").text();
    entityCache.set(ref, value);
  }
  return value;
}

function nameEnd(source: string, start: number | null): number {
  if (start === null) return -1;
  TAG_NAME.lastIndex = start;
  const m = TAG_NAME.exec(source);
  return m ? start + m[0].length : -1;
}

function classOf(el: HNode): string {
  return (el.attribs?.class ?? "").trim().split(/\s+/)[0] ?? "";
}

function friendly(el: HNode, withClass: boolean): string {
  const base = FRIENDLY[el.name ?? ""] ?? "Text";
  const cls = withClass ? classOf(el) : "";
  return cls ? `${base} · ${cls}` : base;
}

function isGroupElement(el: HNode): boolean {
  if (el.name === "section" || el.name === "article") return true;
  if (el.attribs && "data-flow-group" in el.attribs) return true;
  return (
    classOf(el) === "slide" || /(^|\s)slide(\s|$)/.test(el.attribs?.class ?? "")
  );
}

function collapse(text: string): string {
  return text.replace(/[ \t\n\r\f]+/g, " ").trim();
}

function truncate(text: string): string {
  return text.length > TITLE_MAX ? `${text.slice(0, TITLE_MAX - 1)}…` : text;
}

/** Visible text of an element, skipped elements excluded. */
function textOf(node: HNode): string {
  if (node.type === "text") return node.data ?? "";
  if (node.name && SKIP.has(node.name)) return "";
  return (node.children ?? []).map(textOf).join("");
}

function firstHeading(node: HNode): HNode | null {
  for (const child of node.children ?? []) {
    if (
      child.type !== "tag" &&
      child.type !== "script" &&
      child.type !== "style"
    )
      continue;
    if (child.name && HEADING.test(child.name)) return child;
    const found = firstHeading(child);
    if (found) return found;
  }
  return null;
}

/** Split a text node's source into units; falls back to one unit if decoding disagrees. */
function tokenize(
  source: string,
  start: number,
  end: number,
  data: string,
  multiline: boolean,
): Unit[] {
  const units: Unit[] = [];
  const raw: string[] = [];
  let i = start;
  while (i < end) {
    if (source[i] === "&") {
      ENTITY.lastIndex = i;
      const m = ENTITY.exec(source);
      if (m && i + m[0].length <= end) {
        const display = decodeEntity(m[0]);
        units.push({ start: i, end: i + m[0].length, display });
        raw.push(display);
        i += m[0].length;
        continue;
      }
    }
    WS.lastIndex = i;
    const ws = WS.exec(source);
    if (ws) {
      const len = Math.min(ws[0].length, end - i);
      const text = source.slice(i, i + len);
      units.push({
        start: i,
        end: i + len,
        display: multiline ? text.replace(/\r\n?/g, "\n") : " ",
      });
      raw.push(text);
      i += len;
      continue;
    }
    const cp = source.codePointAt(i) ?? 0;
    const ch = String.fromCodePoint(cp);
    units.push({ start: i, end: i + ch.length, display: ch });
    raw.push(ch);
    i += ch.length;
  }
  if (raw.join("") === data) return units;
  return [{ start, end, display: multiline ? data : collapse(data) }];
}

function isWsUnit(source: string, u: Unit): boolean {
  return /^[ \t\n\r\f]+$/.test(source.slice(u.start, u.end));
}

interface Draft {
  seg: HtmlSegment;
  block: HNode | null;
  inline: string;
  candidate: number;
}

export function parseHtmlOutline(source: string): ParsedHtmlOutline {
  const $ = load(
    source,
    { xml: { xmlMode: false, withStartIndices: true, withEndIndices: true } },
    true,
  );
  const root = $.root()[0] as unknown as HNode;
  const drafts: Draft[] = [];
  const candidates: HNode[] = [];
  const scripts: ParsedHtmlOutline["scripts"] = [];
  let preludeAt = 0;

  const visit = (node: HNode, candidate: number, multiline: boolean): void => {
    if (node.type === "directive") {
      if (
        /^!doctype/i.test(node.data ?? "") &&
        node.endIndex !== null &&
        preludeAt === 0
      ) {
        preludeAt = node.endIndex + 1;
      }
      return;
    }
    if (node.type === "text") {
      addText(node, candidate, multiline);
      return;
    }
    if (
      node.type !== "tag" &&
      node.type !== "script" &&
      node.type !== "style" &&
      node.type !== "root"
    ) {
      return;
    }
    const name = node.name ?? "";
    if (name === "script") {
      const src = node.attribs?.src;
      scripts.push({
        nameEnd: nameEnd(source, node.startIndex),
        local:
          src === undefined || !/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(src.trim()),
      });
    }
    if (SKIP.has(name)) return;
    let next = candidate;
    if (candidate < 0 && node.type === "tag" && isGroupElement(node)) {
      candidates.push(node);
      next = candidates.length - 1;
    }
    const pre = multiline || PRE_LIKE.has(name);
    for (const child of node.children ?? []) visit(child, next, pre);
  };

  const addText = (
    node: HNode,
    candidate: number,
    multiline: boolean,
  ): void => {
    if (node.startIndex === null || node.endIndex === null) return;
    const start = node.startIndex;
    const end = node.endIndex + 1;
    const units = tokenize(source, start, end, node.data ?? "", multiline);
    let first = 0;
    let last = units.length - 1;
    if (!multiline) {
      while (first <= last && isWsUnit(source, units[first])) first++;
      while (last >= first && isWsUnit(source, units[last])) last--;
    }
    const display = units
      .slice(first, last + 1)
      .map((u) => u.display)
      .join("");
    if (display.trim() === "") return;
    let el = node.parent;
    const chain: HNode[] = [];
    while (el && el.name && INLINE.has(el.name)) {
      chain.unshift(el);
      el = el.parent;
    }
    const innermost = chain[chain.length - 1];
    const inline = chain.map((c) => friendly(c, c === innermost)).join(" › ");
    drafts.push({
      seg: {
        id: drafts.length,
        start,
        end,
        display,
        multiline,
        units,
        first,
        last,
        parentNameEnd: nameEnd(source, node.parent?.startIndex ?? null),
      },
      block: el && el.type !== "root" ? el : null,
      inline,
      candidate,
    });
  };

  visit(root, -1, false);
  const groups = buildGroups(drafts, candidates);
  return {
    segments: drafts.map((d) => d.seg),
    outline: { groups, fieldCount: drafts.length },
    groupElements: candidates.map((c, anchor) => ({
      nameEnd: nameEnd(source, c.startIndex),
      anchor,
    })),
    scripts,
    preludeAt,
  };
}

function buildGroups(drafts: Draft[], candidates: HNode[]): HtmlOutlineGroup[] {
  const groups: HtmlOutlineGroup[] = [];
  let current: HtmlOutlineGroup | undefined;
  let currentKey = "";
  let lastBlock: HNode | null | undefined;

  const open = (
    key: string,
    kind: HtmlOutlineGroupKind,
    title: string,
    anchor: number,
  ): HtmlOutlineGroup => {
    const group: HtmlOutlineGroup = {
      id: groups.length,
      kind,
      title,
      anchor,
      blocks: [],
    };
    groups.push(group);
    currentKey = key;
    lastBlock = undefined;
    return group;
  };
  const headingMode =
    candidates.length === 0 &&
    drafts.some((d) => d.block?.name === "h1" || d.block?.name === "h2");

  for (const d of drafts) {
    let key: string;
    if (d.block?.name === "title") key = "document";
    else if (d.candidate >= 0) key = `c${d.candidate}`;
    else if (
      headingMode &&
      (d.block?.name === "h1" || d.block?.name === "h2") &&
      d.block !== lastBlock
    ) {
      key = `h${d.seg.id}`;
    } else if (headingMode && currentKey.startsWith("h")) key = currentKey;
    else key = candidates.length > 0 || headingMode ? "page-text" : "page";

    if (!current || key !== currentKey) {
      if (key === "document") current = open(key, "document", "Document", -1);
      else if (key.startsWith("c")) {
        const el = candidates[d.candidate];
        const heading = firstHeading(el);
        const label = collapse(heading ? textOf(heading) : "") || d.seg.display;
        const slide = /(^|\s)slide(\s|$)/.test(el.attribs?.class ?? "");
        current = open(
          key,
          slide ? "slide" : "section",
          `${d.candidate + 1} · ${truncate(label)}`,
          d.candidate,
        );
      } else if (key.startsWith("h")) {
        current = open(
          key,
          "heading",
          truncate(collapse(d.block ? textOf(d.block) : d.seg.display)),
          -1,
        );
      } else
        current = open(key, "page", key === "page" ? "Page" : "Page text", -1);
    }
    const group = current;
    let block: HtmlOutlineBlock | undefined =
      group.blocks[group.blocks.length - 1];
    if (!block || d.block !== lastBlock) {
      block = { label: d.block ? friendly(d.block, true) : "Text", fields: [] };
      group.blocks.push(block);
    }
    lastBlock = d.block;
    block.fields.push({
      id: d.seg.id,
      text: d.seg.display,
      multiline: d.seg.multiline,
      ...(d.inline ? { inline: d.inline } : {}),
    });
  }
  return groups;
}

/** Escapes new text for an HTML text node; no-break spaces stay visible as `&nbsp;`. */
export function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\u00a0/g, "&nbsp;");
}

function spliceSegment(
  seg: HtmlSegment,
  after: string,
): { start: number; end: number; text: string } | null {
  const mid = seg.units.slice(seg.first, seg.last + 1);
  let pre = 0;
  let preLen = 0;
  while (pre < mid.length && after.startsWith(mid[pre].display, preLen)) {
    preLen += mid[pre].display.length;
    pre++;
  }
  let suf = 0;
  let sufLen = 0;
  while (suf < mid.length - pre) {
    const d = mid[mid.length - 1 - suf].display;
    if (after.length - sufLen - d.length < preLen) break;
    if (!after.endsWith(d, after.length - sufLen)) break;
    sufLen += d.length;
    suf++;
  }
  const insert = after.slice(preLen, after.length - sufLen);
  const oldCount = mid.length - pre - suf;
  if (oldCount === 0 && insert === "") return null;
  const start = pre < mid.length ? mid[pre].start : mid[mid.length - 1].end;
  const end = oldCount > 0 ? mid[mid.length - 1 - suf].end : start;
  return { start, end, text: escapeHtmlText(insert) };
}

/**
 * Turns field edits into source replacements (end exclusive, non-overlapping).
 * Refuses the whole batch if any edit's `before` no longer matches.
 */
export function applyTextEdits(
  parsed: ParsedHtmlOutline,
  edits: readonly HtmlOutlineEdit[],
): ApplyResult {
  const replacements: Array<{ start: number; end: number; text: string }> = [];
  for (const e of edits) {
    const seg = parsed.segments[e.id];
    if (!seg)
      return {
        ok: false,
        id: e.id,
        reason: "This text is no longer in the file.",
      };
    if (seg.display !== e.before) {
      return {
        ok: false,
        id: e.id,
        reason: "This text changed in the file before the edit arrived.",
      };
    }
    const after = seg.multiline
      ? e.after.replace(/\r\n?/g, "\n")
      : e.after.replace(/\r\n|\r|\n/g, " ");
    if (after === seg.display) continue;
    const r = spliceSegment(seg, after);
    if (r) replacements.push(r);
  }
  return { ok: true, replacements };
}

/**
 * The file with every editable text removed: equal signatures mean two
 * versions differ only in text, so the preview can be patched, not reloaded.
 */
export function markupSignature(
  source: string,
  parsed: ParsedHtmlOutline,
): string {
  let out = "";
  let at = 0;
  for (const seg of parsed.segments) {
    out += source.slice(at, seg.start);
    at = seg.end;
  }
  return out + source.slice(at);
}
