/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import * as path from "path";
import * as yaml from "js-yaml";
import { GraphDatabase } from "./database";
import { extractHashtags, extractTagsFromProp } from "./hashtags";
import {
  isFullTextPath,
  isGraphAttachmentPath,
  isGraphImagePath,
  normalizeWikiLinkTarget,
} from "./graphFileTypes";
import type { ParsedDocument } from "./engineTypes";
import type {
  GraphPropertyKind,
  GraphPropertyValue,
} from "../../shared/propertyTypes";
import { extractFrontmatter } from "../../shared/frontmatterUtils";
import {
  buildFrontmatterKeyInfo,
  frontmatterKeyAtLine,
  type FrontmatterKeyInfo,
} from "./frontmatterKeys";
import { makePropertyRecord } from "./propertyValues";
import { setDocumentParseMeta } from "./sheetStore";
import { decodeHtmlEntities } from "../../shared/htmlEntities";
import {
  extractHeadings,
  headingPlainText,
  toStoredHeadings,
} from "../../shared/headingUtils";
import { maskedLines, maskMarkdownCode } from "../../shared/markdownCode";
import { maskObsidianComments } from "../../shared/reviewComments";
import { parseWikilinkInner } from "../../shared/wikilinkSyntax";
import { extractBlockDefs } from "../../shared/blockRefs";

const WIKI_LINK_REGEX = /!?\[\[([^\]]+)\]\]/g;
// The href is captured as everything inside the parens so a path containing
// spaces still indexes — `([^)\s]+)` stopped at the first space, which silently
// dropped links like `[d](./My Diagram.mmd)` from the index entirely, so
// nothing built on the index (rename fixing, broken-link detection) could see
// them. `splitHrefAndTitle` peels off the optional title afterwards. One level
// of balanced parens is allowed so `[a](x_(1).md)` keeps its `(1)`.
const MARKDOWN_LINK_REGEX = /!?\[[^\]]*\]\(((?:[^()]|\([^()]*\))*)\)/g;

// Reference-style link definitions: `[label]: ./target.md "Optional title"`.
// Up to three leading spaces, per CommonMark.
const MARKDOWN_REF_DEF_REGEX = /^ {0,3}\[[^\]]+\]:[ \t]*(\S.*)$/;

// `(?<![\w-])` keeps `data-href` / `data-src` (lazy-load placeholders) out.
const HTML_A_HREF_REGEX =
  /<a\b[^>]*?(?<![\w-])href\s*=\s*["']([^"']+)["'][^>]*>/gi;

/**
 * Reduces a markdown link's paren contents to just the href, handling the
 * `<...>` escape (how a path with spaces is written portably) and the
 * `"title"` / `'title'` / `(title)` suffixes.
 */
function splitHrefAndTitle(inner: string): string {
  const trimmed = inner.trim();
  if (trimmed.startsWith("<")) {
    const close = trimmed.indexOf(">");
    return (close >= 0 ? trimmed.slice(1, close) : trimmed.slice(1)).trim();
  }
  const titleIdx = trimmed.search(/\s+["'(]/);
  return (titleIdx >= 0 ? trimmed.slice(0, titleIdx) : trimmed).trim();
}
const HTML_IMG_SRC_REGEX =
  /<img\b[^>]*?(?<![\w-])src\s*=\s*["']([^"']+)["'][^>]*?\/?>/gi;

/** A URL scheme (`tel:`, `ftp:`, `vscode:`...). Two+ letters, so `C:/x` is a drive. */
const URL_SCHEME_REGEX = /^[a-z][a-z0-9+.-]+:/i;

function normalizeMarkdownLinkTarget(
  rawTarget: string,
  sourcePath?: string,
): string | null {
  let target = rawTarget.trim();
  if (!target) return null;

  if (target.startsWith("<") && target.endsWith(">")) {
    target = target.slice(1, -1).trim();
  }

  // External or non-file targets: any URL scheme, protocol-relative `//host`,
  // and same-page `#anchor`. None can resolve to a note.
  if (
    URL_SCHEME_REGEX.test(target) ||
    target.startsWith("//") ||
    target.startsWith("#")
  ) {
    return null;
  }

  try {
    target = decodeURIComponent(target);
  } catch {
    // Keep original when URI decoding fails.
  }

  let clean = target.split("#")[0].split("?")[0].trim();
  if (!clean) return null;

  // Normalise separators; strip leading ./ and absolute / (preserves ../ for images).
  clean = clean.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\//, "");
  const cleanLower = clean.toLowerCase();
  if (isGraphAttachmentPath(cleanLower) || isGraphImagePath(cleanLower)) {
    return cleanLower;
  }

  // When the raw href is a relative file reference (./foo.md, ../bar/baz.md,
  // a bare path containing a slash like docs/notes.md, or a bare sibling
  // filename like spec.md) resolve it against the source file's vault-relative
  // directory.  This matches Foam's rule: any non-URL, non-root-absolute
  // markdown link is treated as relative to the source document.
  // Result: "specs/034-file-cmd/spec.md" instead of the bare stem "spec",
  // preventing resolveTarget() from picking the wrong file globally.
  const trimmedRaw = rawTarget.trim();
  const isRelativeHref =
    trimmedRaw.startsWith("./") ||
    trimmedRaw.startsWith("../") ||
    (clean.includes("/") && !cleanLower.startsWith("http")) ||
    path.extname(clean) !== "";
  if (isRelativeHref && sourcePath) {
    const sourceDir = path
      .dirname(sourcePath.replace(/\\/g, "/"))
      .replace(/\\/g, "/");
    // `clean` already has ./ stripped; use it directly as the relative segment.
    const joined = sourceDir === "." ? clean : `${sourceDir}/${clean}`;
    let aboveRoot = false;
    const stack: string[] = [];
    for (const seg of joined.split("/")) {
      if (seg === "..") {
        if (stack.length === 0) {
          aboveRoot = true;
          break;
        }
        stack.pop();
      } else if (seg !== "." && seg !== "") {
        stack.push(seg);
      }
    }
    if (!aboveRoot) {
      const resolved = stack.join("/").toLowerCase();
      if (resolved && !resolved.startsWith("..")) {
        return resolved;
      }
    }
  }

  // Bare reference (no relative hint, or resolved above vault root) — fall back
  // to basename stem for global wikilink-style matching (rank-4 in resolveTarget).
  const base = path.basename(clean);
  const normalized = stripFileTitle(base).trim().toLowerCase();
  return normalized || null;
}

/**
 * Normalise a YAML-parsed tag list: keep non-empty strings (trimmed),
 * stringify numbers/booleans (e.g. `tags: [2024, true]`), drop everything else.
 */
export function normalizeFrontmatterTagList(values: unknown[]): string[] {
  const result: string[] = [];
  for (const v of values) {
    if (typeof v === "string") {
      const t = v.trim();
      if (t) result.push(t);
    } else if (typeof v === "number" || typeof v === "boolean") {
      result.push(String(v));
    }
  }
  return result;
}

/**
 * Extract YAML frontmatter from markdown content.
 *
 * Convention — two property namespaces:
 *   - Regular properties (stored, searchable, displayed in UI)
 *   - System properties (keys starting with `_`) — stored in graph but hidden from UI.
 *     Use `_icon`, `_color`, `_order`, etc. for app-managed metadata.
 *
 * Dynamic relationships need no code here: `parseMarkdownFile` scans the whole
 * file, frontmatter lines included, so `mentor_of: [[Alice]]` becomes a graph
 * edge at its real line. (Reading the parsed YAML instead would miss the
 * unquoted form, which YAML parses as a nested list.)
 */
type ParsedProperty = {
  key: string;
  value: string;
  raw: string;
  kind: GraphPropertyKind;
  typedValue: GraphPropertyValue;
};

function parseFrontmatter(
  content: string,
  keyInfo: FrontmatterKeyInfo,
): {
  properties: ParsedProperty[];
  tags: string[];
  aliases: string[];
  body: string;
  frontmatterParse?: "unparseable";
} {
  const properties: ParsedProperty[] = [];
  const tags: string[] = [];
  const aliases: string[] = [];

  const extracted = extractFrontmatter(content);
  if (!extracted) {
    return { properties, tags, aliases, body: content };
  }

  let parsed: Record<string, unknown> = {};
  if (extracted.yaml.trim() !== "") {
    try {
      const loaded: unknown = yaml.load(extracted.yaml);
      if (loaded === undefined || loaded === null) {
        parsed = {};
      } else if (typeof loaded !== "object" || Array.isArray(loaded)) {
        return {
          properties,
          tags,
          aliases,
          body: content,
          frontmatterParse: "unparseable",
        };
      } else {
        parsed = loaded as Record<string, unknown>;
      }
    } catch {
      return {
        properties,
        tags,
        aliases,
        body: content,
        frontmatterParse: "unparseable",
      };
    }
  }

  if (Object.keys(parsed).length === 0) {
    return { properties, tags, aliases, body: content };
  }

  const body = extracted.body ?? content;

  for (const [key, value] of Object.entries(parsed)) {
    const lowerKey = key.toLowerCase();
    const raw = keyInfo.rawByKey.get(lowerKey) ?? String(value ?? "");
    const record = makePropertyRecord(value, raw);
    const typed: ParsedProperty = {
      key: lowerKey,
      value: String(value ?? ""),
      raw: record.raw,
      kind: record.kind,
      typedValue: record.value,
    };

    // System properties (_key) are stored but skipped from user-visible properties.
    if (lowerKey.startsWith("_")) {
      properties.push(typed);
      continue;
    }

    if (lowerKey === "aliases" || lowerKey === "alias") {
      if (Array.isArray(value)) {
        for (const entry of value) {
          if (typeof entry === "string" && entry.trim()) {
            aliases.push(entry.trim());
          }
        }
      } else if (typeof value === "string" && value.trim()) {
        aliases.push(value.trim());
      }
      properties.push(typed);
      continue;
    }

    if (lowerKey === "tags") {
      // Handle both array and string representations of tags
      if (Array.isArray(value)) {
        tags.push(...normalizeFrontmatterTagList(value));
      } else if (value !== null && typeof value === "object") {
        // Mapping value (e.g. `tags: {a: 1}`): not a tag list, ignore.
      } else {
        const rawValue = String(value ?? "");
        const cleaned = rawValue.trim();
        if (cleaned.startsWith("[") && cleaned.endsWith("]")) {
          tags.push(...extractTagsFromProp(cleaned.slice(1, -1)));
        } else {
          tags.push(...extractTagsFromProp(cleaned.replace(/[[\]]/g, "")));
        }
      }
    } else {
      properties.push(typed);
    }
  }

  return { properties, tags, aliases, body: body.trim() };
}

/**
 * Find the first H1 outside of code and HTML comments: ATX (`# heading`, with
 * an optional closing `#` run) or setext (`heading` over `====`). A `# comment`
 * inside a ```bash block is valid heading syntax but isn't a real heading.
 * Returns the plain text a reader sees (emphasis, links and code-span ticks
 * removed), the same text `extractHeadings` slugs, so `[[My Title]]` can match
 * `# My *Title*`.
 */
function firstH1Heading(body: string): string | null {
  // Decide on the masked lines (a fenced `# comment` is blanked there), but
  // read text from the originals so inline code in a title survives.
  const rows = maskedLines(body, {
    htmlComments: true,
    obsidianComments: true,
  });
  for (let i = 0; i < rows.length; i++) {
    const { line, scan } = rows[i];
    let raw: string | null = null;
    if (/^ {0,3}#\s/.test(scan)) {
      raw = line.replace(/^ {0,3}#\s+/, "").replace(/\s+#+\s*$/, "");
    } else if (
      scan.trim() !== "" &&
      !/^ {4}/.test(scan) &&
      i + 1 < rows.length &&
      /^ {0,3}=+\s*$/.test(rows[i + 1].scan)
    ) {
      raw = line.trim();
    }
    const text = raw === null ? "" : headingPlainText(raw);
    if (text) return text;
  }
  return null;
}

/**
 * Parse a markdown file and extract all graph-relevant data.
 */
export function parseMarkdownFile(
  content: string,
  filePath: string,
): ParsedDocument {
  // CRLF files: `.` in the line regexes doesn't match `\r`, so `# Title\r`
  // had no title and `[a]: ./x.md\r` no reference definition.
  content = content.replace(/\r\n?/g, "\n");
  const keyInfo = buildFrontmatterKeyInfo(content);
  const {
    properties,
    tags: fmTags,
    aliases,
    body,
    frontmatterParse,
  } = parseFrontmatter(content, keyInfo);

  // Extract title: frontmatter title → first H1 → filename
  let title = "";
  const titleProp = properties.find((p) => p.key === "title");
  if (titleProp) {
    // YAML already unquoted the value; strip only a surviving matched pair
    // (a title that itself starts and ends with a quote), never one side.
    title = titleProp.value.replace(/^(["'])(.*)\1$/s, "$2");
  }
  if (!title) {
    const h1 = firstH1Heading(body);
    if (h1) {
      title = h1;
    }
  }
  if (!title) {
    title = path.basename(filePath, path.extname(filePath));
  }
  // Titles come straight from raw text (frontmatter value or H1 line), never
  // through a markdown text-node parser — decode literal HTML entities (e.g.
  // "&amp;" written by an author or produced by an export) so they
  // display as the character they represent everywhere this title is shown
  // (wikilinks, the knowledge graph, and markdown-file-link resolution).
  title = decodeHtmlEntities(title);

  // Extract wiki-links [[target]]
  const links: ParsedDocument["links"] = [];
  const lines = content.split("\n");
  // Links match against the code-masked line (fences and inline code blanked,
  // same length and line numbers); context text uses the original line.
  const scanLines = maskMarkdownCode(content, {
    htmlComments: true,
    obsidianComments: true,
  }).split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const scan = scanLines[i];
    if (scan.trim() === "") continue;

    let match: RegExpExecArray | null;
    WIKI_LINK_REGEX.lastIndex = 0;
    while ((match = WIKI_LINK_REGEX.exec(scan)) !== null) {
      const normalizedTarget = normalizeWikiLinkTarget(match[1]);
      if (!normalizedTarget) continue;
      const parts = parseWikilinkInner(match[1]);

      const start = Math.max(0, match.index - 40);
      const end = Math.min(line.length, match.index + match[0].length + 40);
      const context =
        (start > 0 ? "..." : "") +
        line.slice(start, end).trim() +
        (end < line.length ? "..." : "");

      const propertyKey = frontmatterKeyAtLine(keyInfo, i + 1);
      links.push({
        target: normalizedTarget,
        rawTarget: normalizedTarget,
        linkType: "wikilink",
        ...(parts.fragment ? { fragment: parts.fragment } : {}),
        ...(parts.alias ? { alias: parts.alias } : {}),
        ...(match[0].startsWith("!") ? { embedded: true } : {}),
        ...(propertyKey ? { propertyKey } : {}),
        lineNumber: i + 1,
        context,
      });
    }

    // Extract standard markdown links/images [text](target) and ![alt](target)
    MARKDOWN_LINK_REGEX.lastIndex = 0;
    while ((match = MARKDOWN_LINK_REGEX.exec(scan)) !== null) {
      const href = splitHrefAndTitle(match[1]);
      const normalizedTarget = normalizeMarkdownLinkTarget(href, filePath);
      if (!normalizedTarget) continue;

      const start = Math.max(0, match.index - 40);
      const end = Math.min(line.length, match.index + match[0].length + 40);
      const context =
        (start > 0 ? "..." : "") +
        line.slice(start, end).trim() +
        (end < line.length ? "..." : "");

      links.push({
        target: normalizedTarget,
        // The bare href, with any `<>` escape and title already stripped —
        // consumers resolve rawTarget as a path, so `<./a b.md>` must not
        // reach them with the brackets still attached.
        rawTarget: href,
        linkType: "markdown",
        lineNumber: i + 1,
        context,
      });
    }

    // Extract reference-style link definitions: [label]: ./target.md
    const refDefMatch = MARKDOWN_REF_DEF_REGEX.exec(scan);
    if (refDefMatch) {
      const href = splitHrefAndTitle(refDefMatch[1]);
      const normalizedTarget = normalizeMarkdownLinkTarget(href, filePath);
      if (normalizedTarget) {
        links.push({
          target: normalizedTarget,
          rawTarget: href,
          linkType: "markdown",
          lineNumber: i + 1,
          context: line.trim(),
        });
      }
    }

    // Extract HTML <a href="..."> tags
    HTML_A_HREF_REGEX.lastIndex = 0;
    while ((match = HTML_A_HREF_REGEX.exec(scan)) !== null) {
      const normalizedTarget = normalizeMarkdownLinkTarget(match[1], filePath);
      if (!normalizedTarget) continue;

      const start = Math.max(0, match.index - 40);
      const end = Math.min(line.length, match.index + match[0].length + 40);
      const context =
        (start > 0 ? "..." : "") +
        line.slice(start, end).trim() +
        (end < line.length ? "..." : "");

      links.push({
        target: normalizedTarget,
        rawTarget: match[1],
        linkType: "markdown",
        lineNumber: i + 1,
        context,
      });
    }

    // Extract HTML <img src="..."> tags
    HTML_IMG_SRC_REGEX.lastIndex = 0;
    while ((match = HTML_IMG_SRC_REGEX.exec(scan)) !== null) {
      const normalizedTarget = normalizeMarkdownLinkTarget(match[1], filePath);
      if (!normalizedTarget) continue;

      const start = Math.max(0, match.index - 40);
      const end = Math.min(line.length, match.index + match[0].length + 40);
      const context =
        (start > 0 ? "..." : "") +
        line.slice(start, end).trim() +
        (end < line.length ? "..." : "");

      links.push({
        target: normalizedTarget,
        rawTarget: match[1],
        linkType: "markdown",
        lineNumber: i + 1,
        context,
      });
    }
  }

  // Extract inline #tags from body only (skip code fences)
  const inlineTags: ParsedDocument["tags"] = [];
  const bodyLines = maskMarkdownCode(body, {
    htmlComments: true,
    obsidianComments: true,
  }).split("\n");
  for (const line of bodyLines) {
    for (const { label } of extractHashtags(line)) {
      inlineTags.push({ tag: label, source: "inline" });
    }
  }

  // Combine and deduplicate tags (case-insensitive)
  const allTags: ParsedDocument["tags"] = [
    ...fmTags.map((tag) => ({ tag, source: "frontmatter" as const })),
    ...inlineTags,
  ];
  const seen = new Set<string>();
  const dedupedTags = allTags.filter((t) => {
    const key = t.tag.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return {
    title,
    aliases,
    links,
    tags: dedupedTags,
    properties,
    ...(frontmatterParse ? { frontmatterParse } : {}),
    bodyText: maskObsidianComments(body),
    headings: toStoredHeadings(extractHeadings(content)),
    blocks: extractBlockDefs(content).map((b) => b.id),
  };
}

function stripFileTitle(filePath: string): string {
  const fileName = path.basename(filePath);
  const multiPartSuffixes = [".drawio.svg"];
  for (const suffix of multiPartSuffixes) {
    if (fileName.toLowerCase().endsWith(suffix)) {
      return fileName.slice(0, -suffix.length);
    }
  }
  return path.basename(filePath, path.extname(filePath));
}

/** Strip a leading UTF-8 BOM, which otherwise breaks `^`-anchored line regexes on line 1. */
function stripBom(content: string): string {
  return content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;
}

export function parseDocumentFile(
  content: string,
  filePath: string,
): ParsedDocument {
  content = stripBom(content);
  const ext = path.extname(filePath).toLowerCase();
  const markdownExtensions = new Set([".md", ".markdown"]);
  if (markdownExtensions.has(ext)) {
    return parseMarkdownFile(content, filePath);
  }

  return {
    title: stripFileTitle(filePath),
    links: [],
    tags: [],
    properties: [],
    bodyText: content,
  };
}

/**
 * Store all parsed data for a document into the database.
 * Clears existing data first, then inserts links, tags, optional properties, and FTS.
 * Does NOT call resolveLinks() or scheduleSave() — that is the caller's responsibility.
 */
/** Longest body stored for full-text search (spec 172 B1). */
export const FULL_TEXT_MAX_CHARS = 1_000_000;

/**
 * Whether a document's text goes into full-text search: the setting is on,
 * the type is text (FULL_TEXT_EXTENSIONS), and the body is ≤ 1 MB with no
 * NUL byte.
 */
function shouldStoreFullText(
  relPath: string,
  body: string,
  fullTextSearch: boolean,
): boolean {
  if (!fullTextSearch) return false;
  if (!isFullTextPath(relPath)) return false;
  if (body.length > FULL_TEXT_MAX_CHARS) return false;
  return !body.includes("\u0000");
}

export function storeDocumentData(
  db: GraphDatabase,
  docId: number,
  parsed: ParsedDocument,
  includeProperties: boolean,
  relPath: string,
): void {
  db.clearDocumentData(docId, includeProperties);
  for (const link of parsed.links) {
    db.insertLink(
      docId,
      link.target,
      link.lineNumber,
      link.context,
      link.rawTarget,
      link.linkType,
      link.fragment ?? "",
      link.alias ?? "",
      link.embedded === true,
      link.propertyKey ?? "",
    );
  }
  for (const tag of parsed.tags) {
    db.insertTag(docId, tag.tag, tag.source);
  }
  if (includeProperties) {
    for (const prop of parsed.properties) {
      db.insertProperty(
        docId,
        prop.key,
        prop.value,
        prop.raw,
        prop.kind,
        prop.typedValue,
      );
    }
    setDocumentParseMeta(
      db,
      docId,
      false,
      parsed.frontmatterParse === "unparseable" ? "unparseable" : "ok",
    );
  }
  db.replaceHeadings(docId, parsed.headings);
  db.replaceBlocks(docId, parsed.blocks);
  // clearDocumentData above already dropped any earlier FTS row.
  if (
    shouldStoreFullText(relPath, parsed.bodyText, db.getConfig().fullTextSearch)
  ) {
    db.upsertFts(docId, parsed.title, parsed.bodyText);
  }
}

/**
 * Parse a document from raw content and store all its data in the database.
 * Convenience wrapper over parseDocumentFile + upsertDocument + storeDocumentData.
 * Does NOT call resolveLinks() or scheduleSave().
 */
export function indexDocumentContent(
  db: GraphDatabase,
  relPath: string,
  content: string,
  hash: string,
  includeProperties: boolean,
): void {
  const parsed = parseDocumentFile(content, relPath);
  const docId = db.upsertDocument(relPath, parsed.title, hash, parsed.aliases);
  storeDocumentData(db, docId, parsed, includeProperties, relPath);
}
