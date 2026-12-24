/**
 * The one heading model shared by host, webview and MCP code: GitHub-exact
 * anchor slugs, the legacy slug Flow used to write, a fence-aware ATX heading
 * parser and a section finder for `file.md#fragment` / `[[note#Heading]]`.
 */

import { maskObsidianComments } from "./reviewComments";

/**
 * GitHub's anchor slug (github-slugger): lowercase, drop everything except
 * Unicode letters, marks, numbers, connector punctuation, spaces and hyphens,
 * then turn each space into a hyphen. Hyphens are never collapsed or trimmed,
 * so `Webview ↔ host message` becomes `webview--host-message`.
 */
export function githubSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
    .replace(/ /g, "-");
}

/**
 * The collapsed, ASCII-only slug Flow generated before it matched GitHub.
 * Only used to keep resolving links Flow wrote in that form.
 */
export function legacySlug(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^\w-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function uniqueSlug(base: string, existingSlugs: Set<string>): string {
  let slug = base;
  let counter = 1;
  while (existingSlugs.has(slug)) {
    slug = `${base}-${counter}`;
    counter++;
  }
  existingSlugs.add(slug);
  return slug;
}

/**
 * GitHub anchor slug for a heading's plain text, with duplicate handling.
 * Updates existingSlugs in-place; pass the same Set across all headings in a
 * document to get `slug`, `slug-1`, `slug-2`, ... like GitHub.
 */
export function generateGfmSlug(
  text: string,
  existingSlugs: Set<string>,
): string {
  return uniqueSlug(githubSlug(text), existingSlugs);
}

/** Legacy-slug counterpart of `generateGfmSlug`, with its own duplicate set. */
export function generateLegacySlug(
  text: string,
  existingSlugs: Set<string>,
): string {
  return uniqueSlug(legacySlug(text), existingSlugs);
}

const CODE_PLACEHOLDER = "\u0000";

/**
 * The text GitHub renders for raw ATX heading source, which is what its slug
 * is computed from: link and image labels, wikilink aliases, code span
 * contents, without emphasis markers or HTML tags.
 */
export function headingPlainText(raw: string): string {
  const codeSpans: string[] = [];
  // Review comments are annotations, not heading text.
  let text = maskObsidianComments(raw).replace(
    /(`+)([\s\S]*?[^`])\1(?!`)/g,
    (_m, _ticks, inner) => {
      codeSpans.push(String(inner).trim());
      return `${CODE_PLACEHOLDER}${codeSpans.length - 1}${CODE_PLACEHOLDER}`;
    },
  );
  text = text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\[[^\]]*\]/g, "$1")
    .replace(/<\/?[A-Za-z][^>]*>/g, "")
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, "$1")
    .replace(/(\*{1,3})(?=\S)([\s\S]*?\S)\1/g, "$2")
    // Underscore emphasis is not intraword, so `snake_case` keeps its `_`.
    .replace(
      /(^|[^\p{L}\p{N}_])(_{1,3})(?=\S)([\s\S]*?\S)\2(?![\p{L}\p{N}_])/gu,
      "$1$3",
    );
  const restore = new RegExp(
    `${CODE_PLACEHOLDER}(\\d+)${CODE_PLACEHOLDER}`,
    "g",
  );
  return text.replace(restore, (_m, i) => codeSpans[Number(i)] ?? "").trim();
}

export interface HeadingInfo {
  /** 1–6, from the number of leading `#`s. */
  level: number;
  /** Plain text as GitHub renders it (see `headingPlainText`). */
  text: string;
  /** Heading source after the `#`s, closing `#` sequence stripped. */
  raw: string;
  /** GitHub anchor slug, including the duplicate suffix (`-1`, `-2`, ...). */
  slug: string;
  /** Legacy Flow slug, duplicate-suffixed independently of `slug`. */
  legacySlug: string;
  /** 0-based line index of the heading within the content. */
  line: number;
}

const ATX_HEADING = /^ {0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/;
const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})/;

/** Index of the first line after a leading YAML frontmatter block, else 0. */
function frontmatterEnd(lines: string[]): number {
  if (lines[0]?.trim() !== "---") return 0;
  for (let i = 1; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t === "---" || t === "...") return i + 1;
  }
  return 0;
}

/**
 * Every ATX heading in document order. Skips leading YAML frontmatter and
 * fenced code (``` or ~~~; a fence closes only on the same character with at
 * least as many markers), so `# comment` in a code sample is not a heading.
 */
export function extractHeadings(content: string): HeadingInfo[] {
  const lines = maskObsidianComments(content).split(/\r?\n/);
  const headings: HeadingInfo[] = [];
  const githubSeen = new Set<string>();
  const legacySeen = new Set<string>();
  let fence: { char: string; length: number } | null = null;
  for (let i = frontmatterEnd(lines); i < lines.length; i++) {
    const line = lines[i];
    if (fence) {
      const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line);
      if (
        close &&
        close[1][0] === fence.char &&
        close[1].length >= fence.length
      ) {
        fence = null;
      }
      continue;
    }
    const open = FENCE_OPEN.exec(line);
    if (open) {
      fence = { char: open[1][0], length: open[1].length };
      continue;
    }
    const match = ATX_HEADING.exec(line);
    if (!match) continue;
    const raw = match[2];
    const text = headingPlainText(raw);
    headings.push({
      level: match[1].length,
      text,
      raw,
      slug: generateGfmSlug(text, githubSeen),
      legacySlug: generateLegacySlug(text, legacySeen),
      line: i,
    });
  }
  return headings;
}

export interface FoundSection {
  heading: HeadingInfo;
  /** Plain texts of the ancestors and the heading itself; a level-1 ancestor
   * (the document title) is left out. */
  breadcrumb: string[];
  /** Markdown after the heading line up to the next heading of the same or
   * higher level (or end of file), trimmed. */
  body: string;
  matchedBy: "slug" | "legacy" | "text";
}

function decodeFragment(fragment: string): string {
  const stripped = fragment.trim().replace(/^#/, "");
  try {
    return decodeURIComponent(stripped).trim();
  } catch {
    return stripped.trim();
  }
}

/**
 * The heading a link fragment points at, matched as `findSection` documents:
 * GitHub slug, legacy slug, heading text, then the fragment's GitHub slug.
 */
export function matchHeading(
  headings: readonly HeadingInfo[],
  fragment: string,
): {
  heading: HeadingInfo;
  index: number;
  matchedBy: FoundSection["matchedBy"];
} | null {
  const frag = decodeFragment(fragment);
  if (!frag) return null;
  const lower = frag.toLowerCase();
  const fragSlug = githubSlug(frag);
  let index = headings.findIndex((h) => h.slug === frag);
  let matchedBy: FoundSection["matchedBy"] = "slug";
  if (index === -1) {
    index = headings.findIndex((h) => h.legacySlug === frag);
    matchedBy = "legacy";
  }
  if (index === -1) {
    index = headings.findIndex((h) => h.text.toLowerCase() === lower);
    matchedBy = "text";
  }
  if (index === -1 && fragSlug) {
    index = headings.findIndex((h) => h.slug === fragSlug);
  }
  if (index === -1) return null;
  return { heading: headings[index], index, matchedBy };
}

/** A heading as the graph stores it (`graph.json` `documents[path].headings`,
 * spec 172): no raw source and no legacy slug, which `headingsFromStored`
 * recomputes. */
export interface StoredHeading {
  level: number;
  text: string;
  slug: string;
  line: number;
}

/** The stored fields of each heading, in document order. */
export function toStoredHeadings(
  headings: readonly HeadingInfo[],
): StoredHeading[] {
  return headings.map(({ level, text, slug, line }) => ({
    level,
    text,
    slug,
    line,
  }));
}

/** Stored headings as `HeadingInfo`: `raw` is the plain text and legacy
 * slugs are recomputed from it in order, exactly as `extractHeadings` does. */
export function headingsFromStored(
  stored: readonly StoredHeading[],
): HeadingInfo[] {
  const legacySeen = new Set<string>();
  return stored.map(({ level, text, slug, line }) => ({
    level,
    text,
    raw: text,
    slug,
    legacySlug: generateLegacySlug(text, legacySeen),
    line,
  }));
}

/**
 * Finds the heading a link fragment points at: GitHub slug, then legacy
 * slug, then case-insensitive heading text (`[[note#Heading Text]]`), then a
 * fragment whose GitHub slug equals a heading's slug. Null when nothing
 * matches or the fragment is empty.
 */
export function findSection(
  content: string,
  fragment: string,
): FoundSection | null {
  const headings = extractHeadings(content);
  const match = matchHeading(headings, fragment);
  if (!match) return null;
  const { index, matchedBy } = match;

  const heading = headings[index];
  const breadcrumb = [heading.text];
  let level = heading.level;
  for (let i = index - 1; i >= 0 && level > 1; i--) {
    const h = headings[i];
    if (h.level < level) {
      if (h.level > 1) breadcrumb.unshift(h.text);
      level = h.level;
    }
  }

  const next = headings.slice(index + 1).find((h) => h.level <= heading.level);
  const lines = content.split(/\r?\n/);
  const body = lines
    .slice(heading.line + 1, next ? next.line : lines.length)
    .join("\n")
    .trim();
  return { heading, breadcrumb, body, matchedBy };
}
