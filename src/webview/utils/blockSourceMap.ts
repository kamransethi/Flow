/**
 * Block source map (spec 146, ADR 0005): remembers the Markdown the editor
 * was loaded from, and which slice of it each top-level block came from, so
 * the save path can write untouched blocks back byte for byte and serialize
 * only the blocks that changed.
 *
 * Lifecycle:
 * - `recordLoadedSource(editor, markdown)` runs on every full load (open,
 *   external reload, revert) via `setMarkdownContentWithoutHistory`. It is
 *   cheap: it snapshots the LF text and the loaded top-level nodes.
 * - The slice ranges are computed lazily on the first save after a load
 *   (`getBlockSourceMap`) and cached until the next load.
 *
 * Range building is conservative: the text is lexed into top-level tokens
 * (their `raw` strings must tile the text exactly), each token (or a run of
 * consecutive tokens, for extensions whose block spans several Marked tokens)
 * is parsed alone and must produce exactly the nodes the whole-document parse
 * produced at that position. Anything that does not line up makes the map
 * unavailable, and the caller serializes the whole document instead.
 */

import type { JSONContent } from "@tiptap/core";

/** The lexer shape exposed by the editor's configured Marked instance. */
export interface MarkdownLexer {
  lexer(text: string): Array<{ type: string; raw: string }>;
}

/** True for a top-level empty paragraph (a blank-line marker, not content). */
export function isEmptyParagraph(node: JSONContent): boolean {
  if (node.type !== "paragraph") return false;

  // Blank-line placeholder nodes must be preserved — they represent intentional blank lines.
  if (node.attrs?.blankLine === true) return false;

  const content = node.content;
  if (!Array.isArray(content) || content.length === 0) return true;

  return !content.some(isMeaningfulInlineNode);
}

function isMeaningfulInlineNode(node: JSONContent): boolean {
  if (!node || typeof node.type !== "string") return false;

  if (node.type === "hardBreak" || node.type === "hard_break") return false;

  if (node.type === "text") {
    const text = typeof node.text === "string" ? node.text : "";
    return text.trim().length > 0;
  }

  return true;
}

/**
 * Returns how many extra blank lines a blankLinePlaceholder node represents.
 * Returns 0 if the node is not a placeholder.
 */
export function getBlankLinePlaceholderCount(node: JSONContent): number {
  if (node.type !== "blankLinePlaceholder") return 0;
  const count = node.attrs?.blankCount;
  return typeof count === "number" && count > 0 ? count : 1;
}

/** A top-level content block and the blank lines the document had before it. */
export interface ContentBlock {
  node: JSONContent;
  emptyBefore: number;
}

/**
 * Splits top-level nodes into content blocks. Empty paragraphs and blank-line
 * placeholders are not blocks; they count as blank lines before the next one.
 * Trailing blank markers (cursor placeholders) are dropped.
 */
export function toContentBlocks(nodes: JSONContent[]): ContentBlock[] {
  const blocks: ContentBlock[] = [];
  let pendingEmpty = 0;
  for (const node of nodes) {
    const placeholderBlanks = getBlankLinePlaceholderCount(node);
    if (isEmptyParagraph(node)) {
      // The parser reads 2k+1 blank lines as k empty paragraphs (@tiptap/markdown
      // createImplicitEmptyParagraphsFromSpace), so each one is written back as
      // two blank lines; one blank line each made every save lose lines.
      pendingEmpty += 2;
    } else if (placeholderBlanks > 0) {
      pendingEmpty += placeholderBlanks;
    } else {
      blocks.push({ node, emptyBefore: pendingEmpty });
      pendingEmpty = 0;
    }
  }
  return blocks;
}

/** One source slice and the consecutive baseline blocks it produced. */
export interface SourceSegment {
  /** `[start, end)` in `BlockSourceMap.text`, trailing newlines excluded. */
  start: number;
  end: number;
  /** Index of its first block in `BlockSourceMap.blocks`. */
  firstBlock: number;
  /** Number of blocks it produced (1 for nearly every block). */
  blockCount: number;
}

export interface BlockSourceMap {
  /** The loaded Markdown body, LF line endings. */
  text: string;
  /** Baseline content blocks: `JSON.stringify` of each node as loaded. */
  blocks: Array<{ json: string; emptyBefore: number }>;
  /** Segments in document order, tiling the blocks. */
  segments: SourceSegment[];
  /** For each baseline block, the index of its segment. */
  segmentOfBlock: number[];
}

export type SourceMapResult =
  { map: BlockSourceMap } | { map: null; reason: string };

type ParseFn = (markdown: string) => JSONContent;

interface LoadedSource {
  text: string;
  blocks: Array<{ json: string; emptyBefore: number; type: string }>;
  built?: SourceMapResult;
}

const loadedSources = new WeakMap<object, LoadedSource>();

/** Joins consecutive Marked tokens a block extension consumes at most. */
const MAX_TOKENS_PER_BLOCK = 24;

function lexTopLevel(
  text: string,
  lexer: MarkdownLexer | undefined,
): Array<{ type: string; raw: string }> | null {
  if (!lexer || typeof lexer.lexer !== "function") return null;
  return lexer.lexer(text);
}

export const toLf = (text: string): string => text.replace(/\r\n?/g, "\n");

/**
 * Records the Markdown `editor` was just loaded from. Call right after the
 * load transaction, so the snapshot is the document the load produced.
 */
export function recordLoadedSource(
  editor: { getJSON?: () => JSONContent },
  markdown: string,
): void {
  if (typeof editor.getJSON !== "function") {
    loadedSources.delete(editor);
    return;
  }
  const blocks = toContentBlocks(editor.getJSON().content ?? []).map(
    ({ node, emptyBefore }) => ({
      json: JSON.stringify(node),
      emptyBefore,
      type: node.type ?? "",
    }),
  );
  loadedSources.set(editor, { text: toLf(markdown), blocks });
}

/** The Markdown `editor` was last loaded from (LF endings), if recorded. */
export function getLoadedSourceText(editor: object): string | undefined {
  return loadedSources.get(editor)?.text;
}

/** The source map for `editor`'s last load, building it on first use. */
export function getBlockSourceMap(
  editor: object,
  parse: ParseFn | undefined,
  lexer?: MarkdownLexer,
): SourceMapResult {
  const loaded = loadedSources.get(editor);
  if (!loaded) return { map: null, reason: "no source map (never loaded)" };
  if (!loaded.built) {
    if (typeof parse !== "function") {
      return { map: null, reason: "no source map (no Markdown parser)" };
    }
    try {
      loaded.built = buildSourceMap(loaded, parse, lexer);
    } catch (error) {
      loaded.built = {
        map: null,
        reason: `source map build failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      };
    }
  }
  return loaded.built;
}

function buildSourceMap(
  loaded: LoadedSource,
  parse: ParseFn,
  lexer?: MarkdownLexer,
): SourceMapResult {
  const { text, blocks } = loaded;
  const fail = (why: string): SourceMapResult => ({
    map: null,
    reason: `source map unavailable: ${why}`,
  });

  const tokens = lexTopLevel(text, lexer);
  if (!tokens) return fail("no Markdown lexer");
  if (tokens.map((t) => t.raw).join("") !== text) {
    return fail("block tokens do not tile the source");
  }

  // Link definitions apply document-wide: a slice parsed alone would read
  // `[a][ref]` as text. Append them to every slice parse (spec 153 A2).
  const definitions = tokens
    .filter((t) => t.type === "def")
    .map((t) => t.raw.replace(/\n*$/, "\n"))
    .join("");
  const parseSlice: ParseFn = (md) =>
    parse(definitions ? `${md}\n\n${definitions}` : md);

  // The whole-document parse, content blocks only, as comparable strings.
  const full = toContentBlocks(parse(text).content ?? []).map((b) =>
    JSON.stringify(b.node),
  );
  if (full.length !== blocks.length) {
    return fail("parsed block count differs from the loaded document");
  }
  for (let i = 0; i < full.length; i++) {
    const parsedType = (JSON.parse(full[i]) as JSONContent).type ?? "";
    if (parsedType !== blocks[i].type) {
      return fail(`block ${i} type differs from the loaded document`);
    }
  }

  const chunks: Array<{ start: number; end: number }> = [];
  let offset = 0;
  for (const token of tokens) {
    const start = offset;
    offset += token.raw.length;
    if (token.type === "space") continue;
    const trimmed = token.raw.replace(/\n+$/, "");
    if (trimmed.length === 0) continue;
    chunks.push({ start, end: start + trimmed.length });
  }

  const segments: SourceSegment[] = [];
  const segmentOfBlock: number[] = [];
  let cursor = 0;
  for (let t = 0; t < chunks.length;) {
    let matched = false;
    const maxJoin = Math.min(MAX_TOKENS_PER_BLOCK, chunks.length - t);
    for (let m = 0; m < maxJoin; m++) {
      const start = chunks[t].start;
      const end = chunks[t + m].end;
      const nodes = toContentBlocks(
        parseSlice(text.slice(start, end)).content ?? [],
      ).map((b) => JSON.stringify(b.node));
      if (nodes.length === 0 && m === 0) {
        // Parses to nothing (a link definition, a comment): gap material.
        t += 1;
        matched = true;
        break;
      }
      if (
        nodes.length > 0 &&
        cursor + nodes.length <= full.length &&
        nodes.every((n, q) => n === full[cursor + q])
      ) {
        segments.push({
          start,
          end,
          firstBlock: cursor,
          blockCount: nodes.length,
        });
        for (let q = 0; q < nodes.length; q++) {
          segmentOfBlock.push(segments.length - 1);
        }
        cursor += nodes.length;
        t += m + 1;
        matched = true;
        break;
      }
    }
    if (!matched) {
      return fail(`no block matches the source at offset ${chunks[t].start}`);
    }
  }
  if (cursor !== full.length) {
    return fail("source slices do not cover every block");
  }

  return {
    map: {
      text,
      blocks: blocks.map(({ json, emptyBefore }) => ({ json, emptyBefore })),
      segments,
      segmentOfBlock,
    },
  };
}

/**
 * Matches current blocks to baseline blocks: common prefix and suffix, then
 * a longest-common-subsequence over the (bounded) middle. Returns, for each
 * current block, the baseline block index it is identical to, or -1.
 */
export function matchBlocks(base: string[], current: string[]): number[] {
  const result = new Array<number>(current.length).fill(-1);
  let prefix = 0;
  const max = Math.min(base.length, current.length);
  while (prefix < max && base[prefix] === current[prefix]) {
    result[prefix] = prefix;
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < max - prefix &&
    base[base.length - 1 - suffix] === current[current.length - 1 - suffix]
  ) {
    result[current.length - 1 - suffix] = base.length - 1 - suffix;
    suffix++;
  }

  const a = base.slice(prefix, base.length - suffix);
  const b = current.slice(prefix, current.length - suffix);
  // LCS is O(n*m): beyond this budget the middle is treated as all changed.
  if (a.length === 0 || b.length === 0 || a.length * b.length > 1_000_000) {
    return result;
  }
  const w = b.length + 1;
  const dp = new Uint32Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i * w + j] =
        a[i] === b[j]
          ? dp[(i + 1) * w + j + 1] + 1
          : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
    }
  }
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) {
      result[prefix + j] = prefix + i;
      i++;
      j++;
    } else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  return result;
}

/**
 * Pairs each unmatched current block with the unmatched baseline block it
 * most likely replaces: within a run of unmatched blocks between two matched
 * anchors, blocks pair in order when both sides have the same count (an
 * in-place edit). Returns the baseline index, or -1 when there is no pair.
 */
export function pairChangedBlocks(
  match: number[],
  baseCount: number,
): number[] {
  const pair = new Array<number>(match.length).fill(-1);
  let prevBase = -1;
  for (let i = 0; i < match.length;) {
    if (match[i] >= 0) {
      prevBase = match[i];
      i++;
      continue;
    }
    let j = i;
    while (j < match.length && match[j] < 0) j++;
    const nextBase = j < match.length ? match[j] : baseCount;
    if (nextBase - prevBase - 1 === j - i) {
      for (let k = 0; k < j - i; k++) pair[i + k] = prevBase + 1 + k;
    }
    i = j;
  }
  return pair;
}

interface TextLeaf {
  text: string;
}

function collectTextLeaves(node: JSONContent, out: TextLeaf[]): void {
  if (typeof node.text === "string") out.push({ text: node.text });
  for (const child of node.content ?? []) collectTextLeaves(child, out);
}

function skeleton(node: JSONContent): string {
  return JSON.stringify(node, (key, value: unknown) =>
    key === "text" ? "" : value,
  );
}

function countOccurrences(haystack: string, needle: string): number {
  let n = 0;
  for (
    let i = haystack.indexOf(needle);
    i >= 0 && n < 2;
    i = haystack.indexOf(needle, i + 1)
  ) {
    n++;
  }
  return n;
}

/**
 * Text-only edits inside a changed block (spec 146): when the old and new
 * node differ in exactly one text run (same structure and marks), patch that
 * run's changed characters into the block's ORIGINAL source instead of using
 * the re-serialized block, so the block keeps its own style (`_emph_`, `*`
 * bullets, setext). The patch is located by a context string that occurs
 * exactly once in the source, and it is only used when it parses to the same
 * content as the serializer's output for the new node. Otherwise `null`: the
 * caller writes the re-serialized block.
 */
export function patchChangedBlock(
  oldSource: string,
  oldNode: JSONContent,
  newNode: JSONContent,
  newSerialized: string,
  parse: (markdown: string) => JSONContent,
): string | null {
  if (skeleton(oldNode) !== skeleton(newNode)) return null;
  const oldLeaves: TextLeaf[] = [];
  const newLeaves: TextLeaf[] = [];
  collectTextLeaves(oldNode, oldLeaves);
  collectTextLeaves(newNode, newLeaves);
  if (oldLeaves.length !== newLeaves.length) return null;
  const changed = oldLeaves
    .map((leaf, i) => (leaf.text === newLeaves[i].text ? -1 : i))
    .filter((i) => i >= 0);
  if (changed.length !== 1) return null;

  const before = oldLeaves[changed[0]].text;
  const after = newLeaves[changed[0]].text;
  const max = Math.min(before.length, after.length);
  let p = 0;
  while (p < max && before[p] === after[p]) p++;
  let s = 0;
  while (
    s < max - p &&
    before[before.length - 1 - s] === after[after.length - 1 - s]
  ) {
    s++;
  }
  const newMid = after.slice(p, after.length - s);

  const candidate = spliceIntoSource(oldSource, before, p, s, newMid);
  if (candidate === null) return null;

  const content = (md: string) =>
    JSON.stringify(toContentBlocks(parse(md).content ?? []).map((b) => b.node));
  return content(candidate) === content(newSerialized) ? candidate : null;
}

/**
 * Replaces `before[p, before.length - s)` with `newMid` inside `source`,
 * located by the shortest context around it that occurs exactly once in
 * `source`. `null` when no such context exists.
 */
function spliceIntoSource(
  source: string,
  before: string,
  p: number,
  s: number,
  newMid: string,
): string | null {
  const oldMid = before.slice(p, before.length - s);
  for (let ctx = 0; ; ctx++) {
    const left = before.slice(Math.max(0, p - ctx), p);
    const right = before.slice(
      before.length - s,
      Math.min(before.length, before.length - s + ctx),
    );
    const needle = left + oldMid + right;
    if (needle.length > 0) {
      const n = countOccurrences(source, needle);
      if (n === 0) return null;
      if (n === 1) {
        const at = source.indexOf(needle) + left.length;
        return source.slice(0, at) + newMid + source.slice(at + oldMid.length);
      }
    }
    if (p - ctx <= 0 && before.length - s + ctx >= before.length) return null;
  }
}
