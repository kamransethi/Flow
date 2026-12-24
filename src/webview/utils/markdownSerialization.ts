/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import type { Editor, JSONContent } from "@tiptap/core";
import { devLog } from "../utils/devLog";
import { fencedLineMask, rewriteOutsideCode } from "../../shared/markdownCode";
import {
  getBlockSourceMap,
  getLoadedSourceText,
  isEmptyParagraph,
  matchBlocks,
  pairChangedBlocks,
  patchChangedBlock,
  toContentBlocks,
  type BlockSourceMap,
  type ContentBlock,
} from "./blockSourceMap";

type MarkdownManager = {
  serialize?: (json: JSONContent) => string;
  parse?: (markdown: string) => JSONContent;
  getMarkdown?: () => string;
  instance?: { lexer?: (text: string) => Array<{ type: string; raw: string }> };
};

export type CompressionOptions = {
  compressTables?: boolean;
  trimBlankLines?: boolean;
};

/**
 * Collapse redundant newlines in the regions outside fenced code blocks.
 */
function normalizeBlankLines(
  markdown: string,
  aggressive: boolean = false,
): string {
  // Normal: Collapse 4+ newlines to 3 (avoids double-blank-line glitches)
  // Aggressive: Collapse 3+ newlines to 2 (one blank line maximum)
  const threshold = aggressive ? 3 : 4;
  const target = aggressive ? "\n\n" : "\n\n\n";
  const regex = new RegExp(`\\n{${threshold},}`, "g");
  const normalized = rewriteOutsideCode(markdown, (text) =>
    text.replace(regex, target),
  );
  return aggressive ? normalized.trim() : normalized;
}

/** Trim the cells of one table line; an escaped `\|` stays inside its cell. */
function compressTableLine(line: string): string {
  return line
    .trim()
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim())
    .join("|");
}

/** A GFM delimiter row: `| --- | :-: |`, `---|---`. */
function isTableDelimiterRow(line: string): boolean {
  if (!line.includes("-")) return false;
  let body = line.trim();
  if (body.startsWith("|")) body = body.slice(1);
  if (body.endsWith("|") && !body.endsWith("\\|")) body = body.slice(0, -1);
  const cells = body.split(/(?<!\\)\|/);
  if (cells.length < 2 && !line.includes("|")) return false;
  return cells.every((cell) => /^\s*:?-+:?\s*$/.test(cell));
}

/**
 * Indexes of lines that belong to a GFM table: a header line with a `|`, the
 * delimiter row under it, and the body rows up to the next blank line or
 * pipe-less line. Prose, inline code or anything else with two `|` is not a
 * table line.
 */
function findTableLines(
  lines: string[],
  protectedLines: boolean[],
): Set<number> {
  const table = new Set<number>();
  for (let i = 1; i < lines.length; i++) {
    if (protectedLines[i - 1] || protectedLines[i]) continue;
    if (!lines[i - 1].includes("|") || !isTableDelimiterRow(lines[i])) continue;
    table.add(i - 1);
    table.add(i);
    let j = i + 1;
    while (
      j < lines.length &&
      !protectedLines[j] &&
      lines[j].trim() !== "" &&
      lines[j].includes("|")
    ) {
      table.add(j);
      j++;
    }
    i = j - 1;
  }
  return table;
}

/**
 * Trailing whitespace is trimmed, except two or more spaces before a
 * non-blank line: that is a hard break in CommonMark (spec 135).
 */
function trimTrailingWhitespace(
  line: string,
  nextLine: string | undefined,
): string {
  const trailing = /[ \t]+$/.exec(line);
  if (!trailing) return line;
  const isBreak =
    nextLine !== undefined &&
    nextLine.trim() !== "" &&
    / {2,}$/.test(trailing[0]) &&
    line.trim() !== "";
  return isBreak
    ? line.replace(/[ \t]+$/, "  ")
    : line.slice(0, trailing.index);
}

function compressMarkdown(
  markdown: string,
  options: CompressionOptions,
): string {
  const protectedLines = fencedLineMask(markdown);
  const lines = markdown.split("\n");
  const tableLines = options.compressTables
    ? findTableLines(lines, protectedLines)
    : new Set<number>();
  let inIndentedCode = false;

  const compressedLines = lines.map((line, index) => {
    if (protectedLines[index]) {
      return line;
    }
    if (inIndentedCode) {
      if (line.trim() === "" || /^( {4}|\t)/.test(line)) {
        return line;
      }
      inIndentedCode = false;
    }

    if (line.trim() === "") {
      return "";
    }

    if (/^( {4}|\t)/.test(line)) {
      inIndentedCode = true;
      return line;
    }

    if (tableLines.has(index)) {
      return compressTableLine(line);
    }

    return trimTrailingWhitespace(line, lines[index + 1]);
  });

  return compressedLines.join("\n");
}

export function stripEmptyDocParagraphsFromJson(doc: JSONContent): JSONContent {
  if (doc.type !== "doc" || !Array.isArray(doc.content)) {
    return doc;
  }

  const nextContent = doc.content.filter((child) => !isEmptyParagraph(child));

  return {
    ...doc,
    content: nextContent,
  };
}

/**
 * Normalizes blank lines only when explicitly requested. Without
 * trimBlankLines, still collapses 5+ consecutive newlines to 4 to prevent
 * runaway blank lines; 1-3 blank lines (\n\n through \n\n\n\n) are kept.
 */
export function sanitizeSerializedMarkdown(
  content: string,
  compression: CompressionOptions = {},
): string {
  // No entity restore: the escaper never writes entities and character
  // references stay literal text (markdownEscaper.ts, ADR 0005).
  if (compression.trimBlankLines) {
    return normalizeBlankLines(content, true);
  }
  return rewriteOutsideCode(content, (text) =>
    text.replace(/\n{5,}/g, "\n\n\n\n"),
  );
}

/**
 * A top-level block could not be serialized. Thrown by
 * `getEditorMarkdownForSync` instead of returning a document without that
 * block: callers abort the save so the file on disk stays as it was.
 */
export class MarkdownSerializationError extends Error {
  readonly blockType: string;

  constructor(blockType: string, cause?: unknown) {
    super(
      `Could not serialize a ${blockType} block: ${
        cause instanceof Error ? cause.message : String(cause ?? "no output")
      }`,
    );
    this.name = "MarkdownSerializationError";
    this.blockType = blockType;
  }
}

export function isMarkdownSerializationError(
  error: unknown,
): error is MarkdownSerializationError {
  return error instanceof MarkdownSerializationError;
}

/**
 * Serialize the editor for saving. Throws `MarkdownSerializationError` when a
 * block's serializer fails, so no caller can write a file that silently lost
 * that block.
 */
export function getEditorMarkdownForSync(
  editor: Editor,
  compression: CompressionOptions = {},
): string {
  const editorUnknown = editor as unknown as {
    markdown?: MarkdownManager;
    storage?: {
      markdown?: MarkdownManager;
    };
    getMarkdown?: () => string;
  };

  const markdownManager =
    editorUnknown.markdown || editorUnknown.storage?.markdown;

  const getFallbackMarkdown = (): string => {
    const directGetMarkdown = editorUnknown.getMarkdown;
    if (typeof directGetMarkdown === "function") {
      const value = directGetMarkdown.call(editor);
      if (typeof value === "string" && value.length > 0) {
        return value;
      }
    }

    const managerGetMarkdown = markdownManager?.getMarkdown;
    if (typeof managerGetMarkdown === "function") {
      const value = managerGetMarkdown.call(markdownManager);
      if (typeof value === "string" && value.length > 0) {
        return value;
      }
    }

    return "";
  };

  const sanitizeSerialized = (content: string): string =>
    sanitizeSerializedMarkdown(content, compression);

  const trySerialize = (label: string, fn: () => string): string | null => {
    let problem: unknown = "returned non-string output";
    try {
      const value = fn();
      if (typeof value === "string") return value;
    } catch (error) {
      problem = error;
    }
    console.error(`[Flow] ${label} failed:`, problem);
    return null;
  };

  const hasMeaningfulDocContent = (doc: JSONContent): boolean => {
    return Array.isArray(doc.content) && doc.content.length > 0;
  };

  if (!markdownManager?.serialize || typeof editor.getJSON !== "function") {
    const fallback = trySerialize(
      "fallback getMarkdown (no serialization manager)",
      getFallbackMarkdown,
    );
    if (fallback !== null) {
      console.warn(
        "[Flow] Serialization manager not found, using fallback. Output len:",
        fallback.length,
      );
      return sanitizeSerialized(fallback);
    }
    console.error(
      "[Flow] Serialization manager missing and fallback failed; returning empty output",
    );
    return "";
  }

  const json = trySerialize("editor.getJSON", () =>
    JSON.stringify(editor.getJSON()),
  );
  if (json === null) {
    const fallback = trySerialize(
      "fallback getMarkdown (after getJSON failure)",
      getFallbackMarkdown,
    );
    return fallback ? sanitizeSerialized(fallback) : "";
  }

  const parsedJson = JSON.parse(json) as JSONContent;
  const nonEmptyDoc = hasMeaningfulDocContent(parsedJson);
  const docNodes = Array.isArray(parsedJson.content) ? parsedJson.content : [];

  // ── Block-by-block serialization with blank line preservation ──────────────
  //
  // Each top-level empty paragraph is treated as an intentional blank line.
  // Non-empty blocks are serialized individually as mini-documents so that
  // the caller's serialize() mock (and real TipTap serializer) can handle
  // one block at a time. Blocks are then joined with \n\n plus one extra \n
  // per preceding empty paragraph.
  //
  // Trailing empty paragraphs are dropped (they are cursor placeholders).
  const blocks: ContentBlock[] = toContentBlocks(docNodes);

  const serializeBlock = (node: JSONContent): string => {
    const blockType = node.type ?? "unknown";
    let result: unknown;
    try {
      result = markdownManager.serialize!({ type: "doc", content: [node] });
    } catch (error) {
      console.error(`[Flow] serialize(${blockType}) failed:`, error);
      throw new MarkdownSerializationError(blockType, error);
    }
    if (typeof result !== "string") {
      console.error(
        `[Flow] serialize(${blockType}) returned non-string output`,
      );
      throw new MarkdownSerializationError(blockType);
    }
    return result;
  };

  /** Spec 153 A4: a block with text must not vanish as a "blank line". */
  const refuseDropped = (node: JSONContent): never => {
    throw new MarkdownSerializationError(node.type ?? "unknown");
  };

  // ── Splice path (spec 146): untouched blocks keep their source bytes ───────
  if (!compression.compressTables && !compression.trimBlankLines) {
    const lexerInstance = markdownManager.instance;
    const lexer =
      lexerInstance && typeof lexerInstance.lexer === "function"
        ? {
            lexer: (text: string) =>
              lexerInstance.lexer!.call(lexerInstance, text),
          }
        : undefined;
    const source = getBlockSourceMap(
      editor,
      markdownManager.parse?.bind(markdownManager),
      lexer,
    );
    let fallbackReason: string | undefined = source.map
      ? undefined
      : source.reason;
    if (source.map) {
      const spliced = spliceUntouchedSource(
        source.map,
        blocks,
        (node) =>
          compressMarkdown(
            serializeBlock(node) ||
              (nodeHasText(node) ? refuseDropped(node) : ""),
            compression,
          ),
        markdownManager.parse!.bind(markdownManager),
      );
      if (spliced.ok) return spliced.markdown;
      fallbackReason = spliced.reason;
    }
    if (fallbackReason) {
      console.warn(
        `[Flow] Untouched source not used, serializing every block: ${fallbackReason}`,
      );
    }
  }

  interface SerializedBlock {
    markdown: string;
    emptyBefore: number;
  }
  const serializedBlocks: SerializedBlock[] = [];
  let pendingBlankFromEmpty = 0; // blank lines from nodes that serialize to ''
  let droppedWithText: JSONContent | undefined;

  for (const { node, emptyBefore } of blocks) {
    const result = serializeBlock(node);
    if (result.length > 0) {
      // The effective blank count includes empty-para gaps + any nodes that
      // serialized to empty string (they are treated as blank lines).
      const effectiveEmptyBefore = emptyBefore + pendingBlankFromEmpty;
      pendingBlankFromEmpty = 0;
      serializedBlocks.push({
        markdown: result,
        emptyBefore: effectiveEmptyBefore,
      });
    } else {
      // This block produced no output → count it as a blank line for the next block.
      pendingBlankFromEmpty += emptyBefore + 1;
      if (nodeHasText(node)) droppedWithText = node;
    }
  }
  // Some blocks were written and one with text vanished: abort the save. When
  // every block is empty the whole-document fallbacks below still apply.
  if (droppedWithText && serializedBlocks.length > 0) {
    refuseDropped(droppedWithText);
  }

  if (serializedBlocks.length > 0) {
    // Join blocks: standard \n\n separator plus one extra \n per empty paragraph.
    let joined = serializedBlocks[0].markdown;
    for (let i = 1; i < serializedBlocks.length; i++) {
      const { markdown, emptyBefore } = serializedBlocks[i];
      joined += "\n\n" + "\n".repeat(emptyBefore) + markdown;
    }

    devLog(
      "[Flow] Block-by-block serialization. Blocks:",
      serializedBlocks.length,
      "Output len:",
      joined.length,
    );

    // Apply trimBlankLines compression if requested, then general compression.
    const trimmed = compression.trimBlankLines
      ? normalizeBlankLines(joined, true)
      : joined;
    return keepSourceTrailingNewline(
      compressMarkdown(trimmed, compression),
      getLoadedSourceText(editor),
      compression,
    );
  }

  // ── Whole-doc fallback: all blocks serialized to empty (or no blocks) ──────
  //
  // This handles: empty documents, compress tests with doc.content:[],
  // and cases where TipTap's serializer only works on the whole document at once.
  const normalizedJson = stripEmptyDocParagraphsFromJson(parsedJson);

  const wholeSerialized = trySerialize(
    "serialize(normalizedDoc fallback)",
    () => markdownManager.serialize!(normalizedJson),
  );
  if (
    wholeSerialized !== null &&
    (wholeSerialized.length > 0 || !nonEmptyDoc)
  ) {
    devLog(
      "[Flow] Whole-doc fallback serialization. Output len:",
      wholeSerialized?.length ?? 0,
    );
    const sanitized = sanitizeSerialized(wholeSerialized);
    return compressMarkdown(sanitized, compression);
  }

  if (wholeSerialized !== null && wholeSerialized.length === 0 && nonEmptyDoc) {
    console.error(
      "[Flow] serialize(normalizedDoc) returned empty string for non-empty document",
    );
  }

  const fallback = trySerialize("fallback getMarkdown", getFallbackMarkdown);
  if (fallback !== null && (fallback.length > 0 || !nonEmptyDoc)) {
    console.warn(
      "[Flow] Using getMarkdown fallback after serializer failures. Output len:",
      fallback.length,
    );
    const sanitized = sanitizeSerialized(fallback);
    return compressMarkdown(sanitized, compression);
  }

  console.error(
    "[Flow] All serialization strategies failed for non-empty document; returning empty output",
  );
  return "";
}

/** True when the node, or a descendant, carries text. */
function nodeHasText(node: JSONContent): boolean {
  if (typeof node.text === "string" && node.text.length > 0) return true;
  return (node.content ?? []).some(nodeHasText);
}

/**
 * The full path joins blocks with no trailing newline. When the loaded file
 * ended with one, write it back (spec 153 A3); `trimBlankLines` keeps one.
 */
function keepSourceTrailingNewline(
  out: string,
  source: string | undefined,
  compression: CompressionOptions,
): string {
  const trailing = source?.match(/\n*$/)?.[0] ?? "";
  if (trailing.length === 0 || out.length === 0) return out;
  return (
    out.replace(/\n+$/, "") + (compression.trimBlankLines ? "\n" : trailing)
  );
}

type SpliceResult =
  { ok: true; markdown: string } | { ok: false; reason?: string };

/**
 * Writes the document as its loaded source, re-serializing only the blocks
 * that differ from the load (spec 146). Untouched blocks are their original
 * slice; the text between two untouched neighbours (blank lines, link
 * definitions) is kept verbatim when their blank-line count is unchanged.
 * Around a changed, inserted or deleted block the standard separator
 * (`\n\n` plus one `\n` per blank line) applies. `ok: false` without a reason
 * means "nothing to splice" (an empty document): use the full path silently.
 */
function spliceUntouchedSource(
  map: BlockSourceMap,
  blocks: ContentBlock[],
  serialize: (node: JSONContent) => string,
  parse: (markdown: string) => JSONContent,
): SpliceResult {
  if (blocks.length === 0 || map.blocks.length === 0) return { ok: false };

  const current = blocks.map((b) => JSON.stringify(b.node));
  const match = matchBlocks(
    map.blocks.map((b) => b.json),
    current,
  );
  if (match.every((m) => m < 0)) {
    return {
      ok: false,
      reason: "the source map matches no block of the current document",
    };
  }

  const pair = pairChangedBlocks(match, map.blocks.length);
  const slice = (from: number, to: number) => map.text.slice(from, to);
  interface Unit {
    text: string;
    segment: number; // -1 when re-serialized
    emptyBefore: number;
  }
  const units: Unit[] = [];
  let pendingBlank = 0;

  for (let i = 0; i < blocks.length;) {
    const base = match[i];
    const segIndex = base >= 0 ? map.segmentOfBlock[base] : -1;
    const seg = segIndex >= 0 ? map.segments[segIndex] : undefined;
    if (seg && base === seg.firstBlock) {
      let whole = true;
      for (let q = 0; q < seg.blockCount; q++) {
        if (
          match[i + q] !== seg.firstBlock + q ||
          (q > 0 &&
            blocks[i + q].emptyBefore !==
              map.blocks[seg.firstBlock + q].emptyBefore)
        ) {
          whole = false;
          break;
        }
      }
      if (whole) {
        units.push({
          text: slice(seg.start, seg.end),
          segment: segIndex,
          emptyBefore: blocks[i].emptyBefore + pendingBlank,
        });
        pendingBlank = 0;
        i += seg.blockCount;
        continue;
      }
    }
    const { node, emptyBefore } = blocks[i];
    const serialized = serialize(node);
    // An in-place text edit keeps the block's own source style when the
    // patched source provably parses to the same content.
    const was = pair[i];
    const wasSeg = was >= 0 ? map.segments[map.segmentOfBlock[was]] : undefined;
    const patched =
      serialized.length > 0 && wasSeg && wasSeg.blockCount === 1
        ? patchChangedBlock(
            slice(wasSeg.start, wasSeg.end),
            JSON.parse(map.blocks[was].json) as JSONContent,
            node,
            serialized,
            parse,
          )
        : null;
    const text = patched ?? serialized;
    if (text.length > 0) {
      units.push({
        text,
        segment: patched !== null ? map.segmentOfBlock[was] : -1,
        emptyBefore: emptyBefore + pendingBlank,
      });
      pendingBlank = 0;
    } else {
      // No output: counts as a blank line before the next block, as below.
      pendingBlank += emptyBefore + 1;
    }
    i++;
  }
  if (units.length === 0) return { ok: false };

  const segs = map.segments;
  const first = units[0];
  let out =
    first.segment === 0 && first.emptyBefore === map.blocks[0].emptyBefore
      ? slice(0, segs[0].start)
      : "";
  out += first.text;
  for (let n = 1; n < units.length; n++) {
    const prev = units[n - 1];
    const unit = units[n];
    const adjacent =
      prev.segment >= 0 &&
      unit.segment === prev.segment + 1 &&
      unit.emptyBefore ===
        map.blocks[segs[unit.segment].firstBlock].emptyBefore;
    out += adjacent
      ? slice(segs[prev.segment].end, segs[unit.segment].start)
      : "\n\n" + "\n".repeat(unit.emptyBefore);
    out += unit.text;
  }
  out += slice(segs[segs.length - 1].end, map.text.length);
  return { ok: true, markdown: out };
}
