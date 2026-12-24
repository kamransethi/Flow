/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * Line-based lint engine for the editor's extended Markdown syntax
 * (spec 120, FR-012..FR-015). Flags only definite mistakes: syntax that
 * renders literally, swallows following content, or loses data.
 *
 * Pure: no `vscode`, no webview imports. Runs in the extension host and in
 * the standalone MCP stdio server.
 *
 * Lines and columns are 0-based; `endColumn` is exclusive.
 */

import {
  ICON_SHORTCODE_SOURCE,
  formatIconId,
  parseIconId,
  parseIconShortcode,
} from "../../shared/iconRef";
import type { IconCatalog } from "./iconCatalog";
import { getLintRule, type LintRuleCode } from "./syntaxRegistry";
import { maskObsidianComments } from "../../shared/reviewComments";

export interface LintOptions {
  /**
   * Known icons for FM010. Absent or `null` (index not built or unreadable)
   * skips the rule, so an unavailable index never produces findings.
   */
  iconCatalog?: IconCatalog | null;
}

export interface MarkdownFinding {
  code: LintRuleCode;
  line: number;
  startColumn: number;
  endColumn: number;
  message: string;
  fix: string;
}

const KNOWN_ALERT_TYPES = new Set([
  "NOTE",
  "TIP",
  "IMPORTANT",
  "WARNING",
  "CAUTION",
]);

/** Leading blockquote markers and indentation, stripped before fence checks. */
const QUOTE_PREFIX_RE = /^(?:\s*>)*\s*/;
const BACKTICK_FENCE_RE = /^(`{3,})([^`]*)$/;
const TILDE_FENCE_RE = /^(~{3,})(.*)$/;
const CLOSING_FENCE_RE = /^(`{3,}|~{3,})\s*$/;

const PANELS_OPEN_RE = /^::: ?panels\b/;
const CONTAINER_OPEN_RE = /^::: ?\S+/;
const CONTAINER_CLOSE_RE = /^:::\s*$/;

const HIGHLIGHT_RE = /(?<!=)==([^\s=](?:[^=]*[^\s=])?)==(?!=)/g;
const ALERT_RE = /^(\s*>\s*)(\[!(\w+)\])/;
const IMAGE_BRACE_WIDTH_RE = /!\[[^\]]*\]\([^)]*\)\{[^}]*width\s*=[^}]*\}?/g;
const IMAGE_EQ_SIZE_RE = /!\[[^\]]*\]\(\S+\s+=\d*x\d*\)/g;
const INLINE_TAG_RE = /<mark\b[^>]*>|<\/mark>|<span\b[^>]*>|<\/span>/gi;
const COLOR_SPAN_RE = /^<span\s+style="color:/i;
const WIKILINK_PIPE_RE = /\[\[[^\]|]*(?<!\\)\|[^\]]*\]\]/;
/** `[[` that starts a wikilink target (not `[[ ` or `'[['` in prose about wikilinks). */
const WIKILINK_OPEN_RE = /\[\[(?=[^\s[\]'"`.,;:!?)])/g;
const SEPARATOR_CELL_RE = /^\s*:?-+:?\s*$/;
/** A whole cell first line that is exactly one icon shortcode (FM010). */
const ICON_LINE_RE = new RegExp(`^${ICON_SHORTCODE_SOURCE}$`);
/** First `<br>` in a cell, which ends its icon line. */
const CELL_BREAK_RE = /<br\s*\/?>/i;
/**
 * Top-level frontmatter `icon:` line (FM010). Group 1: everything up to the
 * value; group 2: the raw value. Key matched case-insensitively, like the
 * properties pane.
 */
const FRONTMATTER_ICON_RE = /^(icon[ \t]*:[ \t]+)(.*)$/i;
/** A whole quoted YAML scalar (group 1 single-, group 2 double-quoted). */
const QUOTED_SCALAR_RE = /^(?:'([^']*)'|"([^"\\]*)")$/;

interface OpenFence {
  char: string;
  length: number;
  line: number;
  column: number;
}

interface CommentState {
  inComment: boolean;
  openLine: number;
  openColumn: number;
}

function addFinding(
  findings: MarkdownFinding[],
  code: LintRuleCode,
  line: number,
  startColumn: number,
  endColumn: number,
  message: string,
): void {
  findings.push({
    code,
    line,
    startColumn,
    endColumn: Math.max(endColumn, startColumn + 1),
    message,
    fix: getLintRule(code).fix,
  });
}

/** Returns the end line index (exclusive) of a leading YAML frontmatter block, or 0. */
function frontmatterEnd(lines: string[]): number {
  if (lines.length === 0 || lines[0].trimEnd() !== "---") return 0;
  for (let i = 1; i < lines.length; i += 1) {
    const t = lines[i].trimEnd();
    if (t === "---" || t === "...") return i + 1;
  }
  return 0;
}

/**
 * Blanks inline code spans and HTML comment content with spaces so columns
 * stay aligned. Comment state carries across lines.
 */
function maskLine(
  line: string,
  lineIndex: number,
  state: CommentState,
): string {
  let out = "";
  let i = 0;
  const n = line.length;
  while (i < n) {
    if (state.inComment) {
      const end = line.indexOf("-->", i);
      if (end === -1) {
        out += " ".repeat(n - i);
        return out;
      }
      out += " ".repeat(end + 3 - i);
      i = end + 3;
      state.inComment = false;
      continue;
    }
    const bt = line.indexOf("`", i);
    const cm = line.indexOf("<!--", i);
    if (bt === -1 && cm === -1) {
      out += line.slice(i);
      return out;
    }
    if (cm !== -1 && (bt === -1 || cm < bt)) {
      out += line.slice(i, cm);
      state.inComment = true;
      state.openLine = lineIndex;
      state.openColumn = cm;
      out += "    ";
      i = cm + 4;
      continue;
    }
    out += line.slice(i, bt);
    if (bt > 0 && line[bt - 1] === "\\") {
      out += "`";
      i = bt + 1;
      continue;
    }
    let j = bt;
    while (j < n && line[j] === "`") j += 1;
    const runLength = j - bt;
    let close = -1;
    let k = j;
    while (k < n) {
      const p = line.indexOf("`", k);
      if (p === -1) break;
      let q = p;
      while (q < n && line[q] === "`") q += 1;
      if (q - p === runLength) {
        close = p;
        break;
      }
      k = q;
    }
    if (close === -1) {
      out += line.slice(bt, j);
      i = j;
      continue;
    }
    out += " ".repeat(close + runLength - bt);
    i = close + runLength;
  }
  return out;
}

/** Positions of unescaped `|` characters in a line. */
function pipePositions(line: string): number[] {
  const positions: number[] = [];
  for (let i = 0; i < line.length; i += 1) {
    if (line[i] === "|" && (i === 0 || line[i - 1] !== "\\")) {
      positions.push(i);
    }
  }
  return positions;
}

interface RowCells {
  count: number;
  /** Column where each cell after the first starts (just after its leading pipe). */
  cellStarts: number[];
  contentEnd: number;
}

/** Splits a table row into cells, ignoring one leading and one trailing pipe. */
function splitRow(line: string): RowCells {
  const prefixLength = (QUOTE_PREFIX_RE.exec(line)?.[0] ?? "").length;
  const contentEnd = line.trimEnd().length;
  let pipes = pipePositions(line).filter(
    (p) => p >= prefixLength && p < contentEnd,
  );
  if (pipes.length > 0 && pipes[0] === prefixLength) {
    pipes = pipes.slice(1);
  }
  if (pipes.length > 0 && pipes[pipes.length - 1] === contentEnd - 1) {
    pipes = pipes.slice(0, -1);
  }
  return {
    count: pipes.length + 1,
    cellStarts: pipes.map((p) => p + 1),
    contentEnd,
  };
}

function isSeparatorRow(line: string, headerCount: number): boolean {
  if (!line.includes("-") || !line.includes("|")) return false;
  const stripped = line.slice((QUOTE_PREFIX_RE.exec(line)?.[0] ?? "").length);
  let body = stripped.trim();
  if (body.startsWith("|")) body = body.slice(1);
  if (body.endsWith("|") && !body.endsWith("\\|")) body = body.slice(0, -1);
  const cells = body.split("|");
  if (cells.length !== headerCount) return false;
  return cells.every((c) => SEPARATOR_CELL_RE.test(c));
}

interface TableInfo {
  headerLine: number;
  /** Inclusive last line of the table (header, separator, body rows). */
  endLine: number;
}

/**
 * Finds GFM tables (header + separator) and flags body rows with more cells
 * than the header (FM005). Returns the tables for other rules.
 */
function scanTables(
  masked: string[],
  isCode: boolean[],
  findings: MarkdownFinding[],
): TableInfo[] {
  const tables: TableInfo[] = [];
  let i = 0;
  while (i < masked.length - 1) {
    if (isCode[i] || isCode[i + 1] || !masked[i].includes("|")) {
      i += 1;
      continue;
    }
    // Cells are counted on the masked line: the editor's parser (marked)
    // does not split a cell on a `|` inside an inline code span.
    const header = splitRow(masked[i]);
    if (!isSeparatorRow(masked[i + 1], header.count)) {
      i += 1;
      continue;
    }
    let end = i + 1;
    for (let r = i + 2; r < masked.length; r += 1) {
      if (isCode[r] || masked[r].trim() === "" || !masked[r].includes("|")) {
        break;
      }
      end = r;
      const row = splitRow(masked[r]);
      if (row.count > header.count) {
        const start = row.cellStarts[header.count - 1] - 1;
        const hint = WIKILINK_PIPE_RE.test(masked[r])
          ? " A `|` inside a wikilink alias splits the cell; write `[[target\\|alias]]` in tables."
          : "";
        addFinding(
          findings,
          "FM005",
          r,
          start,
          row.contentEnd,
          `This table row has ${row.count} cells but the header has ${header.count}; the extra cells are dropped when the table renders.${hint}`,
        );
      }
    }
    tables.push({ headerLine: i, endLine: end });
    i = end + 1;
  }
  return tables;
}

function scanInlineTags(
  unit: { line: number; text: string }[],
  findings: MarkdownFinding[],
): void {
  const markStack: { line: number; column: number; length: number }[] = [];
  const spanStack: {
    line: number;
    column: number;
    length: number;
    color: boolean;
  }[] = [];
  for (const { line, text } of unit) {
    if (!text.includes("<")) continue;
    INLINE_TAG_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = INLINE_TAG_RE.exec(text)) !== null) {
      const tag = m[0];
      const lower = tag.toLowerCase();
      if (lower === "</mark>") {
        markStack.pop();
      } else if (lower === "</span>") {
        spanStack.pop();
      } else if (lower.startsWith("<mark")) {
        if (!tag.endsWith("/>")) {
          markStack.push({ line, column: m.index, length: tag.length });
        }
      } else if (!tag.endsWith("/>")) {
        spanStack.push({
          line,
          column: m.index,
          length: tag.length,
          color: COLOR_SPAN_RE.test(tag),
        });
      }
    }
  }
  for (const open of markStack) {
    addFinding(
      findings,
      "FM002",
      open.line,
      open.column,
      open.column + open.length,
      "`<mark>` is not closed with `</mark>` in the same paragraph or table cell; the highlight does not render and the tag may show as literal text.",
    );
  }
  for (const open of spanStack) {
    if (!open.color) continue;
    addFinding(
      findings,
      "FM002",
      open.line,
      open.column,
      open.column + open.length,
      'Color `<span style="color: ...">` is not closed with `</span>` in the same paragraph or table cell; the color does not render and the tag may show as literal text.',
    );
  }
}

function scanParagraphTags(
  masked: string[],
  isCode: boolean[],
  tableLine: boolean[],
  findings: MarkdownFinding[],
): void {
  let unit: { line: number; text: string }[] = [];
  const flush = (): void => {
    if (unit.length > 0) scanInlineTags(unit, findings);
    unit = [];
  };
  for (let i = 0; i < masked.length; i += 1) {
    if (isCode[i] || masked[i].trim() === "") {
      flush();
      continue;
    }
    if (tableLine[i]) {
      flush();
      scanInlineTags([{ line: i, text: masked[i] }], findings);
      continue;
    }
    unit.push({ line: i, text: masked[i] });
  }
  flush();
}

/** Flags malformed panels fences (FM003); returns the tables inside closed ones. */
function scanPanels(
  masked: string[],
  isCode: boolean[],
  tables: TableInfo[],
  findings: MarkdownFinding[],
): TableInfo[] {
  const panelTables: TableInfo[] = [];
  for (let i = 0; i < masked.length; i += 1) {
    if (isCode[i]) continue;
    const trimmed = masked[i].trim();
    if (!PANELS_OPEN_RE.test(trimmed)) continue;
    const startColumn = masked[i].length - masked[i].trimStart().length;
    const endColumn = masked[i].trimEnd().length;
    let depth = 1;
    let close = -1;
    for (let j = i + 1; j < masked.length; j += 1) {
      if (isCode[j]) continue;
      const t = masked[j].trim();
      if (CONTAINER_CLOSE_RE.test(t)) {
        depth -= 1;
        if (depth === 0) {
          close = j;
          break;
        }
      } else if (CONTAINER_OPEN_RE.test(t)) {
        depth += 1;
      }
    }
    if (close === -1) {
      addFinding(
        findings,
        "FM003",
        i,
        startColumn,
        endColumn,
        "`::: panels` has no closing `:::` line; the fence renders as literal text and no panels appear.",
      );
      continue;
    }
    const inside = tables.filter(
      (t) => t.headerLine > i && t.headerLine + 1 < close,
    );
    panelTables.push(...inside);
    if (inside.length === 0) {
      addFinding(
        findings,
        "FM003",
        i,
        startColumn,
        endColumn,
        "`::: panels` contains no GFM table (header row plus separator row); the fence renders as literal text and no panels appear.",
      );
    }
  }
  return panelTables;
}

/** `[start, end)` column range of each cell's content in a table row. */
function cellRanges(line: string): [number, number][] {
  const row = splitRow(line);
  const prefixLength = (QUOTE_PREFIX_RE.exec(line)?.[0] ?? "").length;
  const firstStart =
    line[prefixLength] === "|" ? prefixLength + 1 : prefixLength;
  const starts = [firstStart, ...row.cellStarts];
  const lastEnd =
    row.contentEnd > 0 &&
    line[row.contentEnd - 1] === "|" &&
    line[row.contentEnd - 2] !== "\\" &&
    row.contentEnd - 1 >= firstStart
      ? row.contentEnd - 1
      : row.contentEnd;
  return starts.map((start, k) => [
    start,
    k + 1 < starts.length ? starts[k + 1] - 1 : lastEnd,
  ]);
}

/**
 * FM010 (panels): a cell whose first line is a well-formed icon shortcode the icon
 * index doesn't know. Text inside code spans or comments (blanked in
 * `masked`) is never an icon.
 */
function scanPanelIcons(
  lines: string[],
  masked: string[],
  panelTables: TableInfo[],
  catalog: IconCatalog,
  findings: MarkdownFinding[],
): void {
  for (const table of panelTables) {
    for (let r = table.headerLine; r <= table.endLine; r += 1) {
      if (r === table.headerLine + 1) continue;
      const line = masked[r];
      for (const [start, end] of cellRanges(line)) {
        const cell = line.slice(start, end);
        const breakAt = cell.search(CELL_BREAK_RE);
        const head = breakAt === -1 ? cell : cell.slice(0, breakAt);
        const text = head.trim();
        if (!ICON_LINE_RE.test(text)) continue;
        const iconStart = start + head.indexOf(text);
        const iconEnd = iconStart + text.length;
        if (lines[r].slice(iconStart, iconEnd) !== text) continue;
        const ref = parseIconShortcode(text);
        if (!ref || catalog.isKnownIcon(ref)) continue;
        addFinding(
          findings,
          "FM010",
          r,
          iconStart,
          iconEnd,
          `Unknown icon \`${formatIconId(ref)}\`; it renders as a missing-icon glyph. Pick one in the editor's icon picker.`,
        );
      }
    }
  }
}

/**
 * The icon id written in a frontmatter `icon:` value and its column range,
 * or null if the value is empty. Strips one pair of quotes and a trailing
 * ` # comment` from plain scalars.
 */
function frontmatterIconValue(
  raw: string,
  offset: number,
): { text: string; start: number } | null {
  const trimmed = raw.trimEnd();
  const comment = trimmed.search(/\s#/);
  const uncommented =
    comment === -1 ? trimmed : trimmed.slice(0, comment).trimEnd();
  const quoted =
    QUOTED_SCALAR_RE.exec(trimmed) ?? QUOTED_SCALAR_RE.exec(uncommented);
  if (quoted) {
    const text = quoted[1] ?? quoted[2] ?? "";
    return text ? { text, start: offset + 1 } : null;
  }
  return uncommented ? { text: uncommented, start: offset } : null;
}

/**
 * FM010 for frontmatter: a top-level `icon:` value that is a well-formed
 * icon id the index doesn't know. Values that are not icon ids (emoji, free
 * text) are not icons and are not flagged.
 */
function scanFrontmatterIcon(
  lines: string[],
  fmEnd: number,
  catalog: IconCatalog,
  findings: MarkdownFinding[],
): void {
  // Line 0 is the opening `---`, line fmEnd - 1 the closing one.
  for (let i = 1; i < fmEnd - 1; i += 1) {
    const m = FRONTMATTER_ICON_RE.exec(lines[i]);
    if (!m) continue;
    const value = frontmatterIconValue(m[2], m[1].length);
    if (!value) continue;
    const ref = parseIconId(value.text);
    if (!ref || catalog.isKnownIcon(ref)) continue;
    addFinding(
      findings,
      "FM010",
      i,
      value.start,
      value.start + value.text.length,
      `Unknown icon \`${value.text}\` in the frontmatter \`icon:\` field; it renders as a missing-icon glyph. Pick one in the editor's icon picker.`,
    );
  }
}

function scanLineRules(
  masked: string[],
  isCode: boolean[],
  findings: MarkdownFinding[],
): void {
  for (let i = 0; i < masked.length; i += 1) {
    if (isCode[i]) continue;
    const line = masked[i];

    if (line.includes("==")) {
      HIGHLIGHT_RE.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = HIGHLIGHT_RE.exec(line)) !== null) {
        addFinding(
          findings,
          "FM001",
          i,
          m.index,
          m.index + m[0].length,
          `\`==${m[1]}==\` highlight syntax is not supported and renders literally with the equals signs.`,
        );
      }
    }

    if (line.includes("[!")) {
      const alert = ALERT_RE.exec(line);
      if (alert && !KNOWN_ALERT_TYPES.has(alert[3].toUpperCase())) {
        const start = alert[1].length;
        addFinding(
          findings,
          "FM004",
          i,
          start,
          start + alert[2].length,
          `\`${alert[2]}\` is not a supported alert type; the block renders as a plain quote with the marker as literal text.`,
        );
      }
    }

    if (line.includes("![")) {
      IMAGE_BRACE_WIDTH_RE.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = IMAGE_BRACE_WIDTH_RE.exec(line)) !== null) {
        addFinding(
          findings,
          "FM006",
          i,
          m.index,
          m.index + m[0].length,
          "`{width=...}` image sizing is not supported; the attribute block renders as literal text after the image.",
        );
      }
      IMAGE_EQ_SIZE_RE.lastIndex = 0;
      while ((m = IMAGE_EQ_SIZE_RE.exec(line)) !== null) {
        addFinding(
          findings,
          "FM006",
          i,
          m.index,
          m.index + m[0].length,
          "`=WxH` image sizing is not supported; the image does not render as intended.",
        );
      }
    }

    if (line.includes("[[")) {
      WIKILINK_OPEN_RE.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = WIKILINK_OPEN_RE.exec(line)) !== null) {
        const open = m.index;
        if (line.indexOf("]]", open + 2) === -1) {
          addFinding(
            findings,
            "FM009",
            i,
            open,
            line.trimEnd().length,
            "`[[` is not closed with `]]` on the same line; it renders as literal text instead of a wikilink.",
          );
          break;
        }
      }
    }
  }
}

export function lintMarkdown(
  text: string,
  options: LintOptions = {},
): MarkdownFinding[] {
  const lines = maskObsidianComments(text)
    .split("\n")
    .map((l) => (l.endsWith("\r") ? l.slice(0, -1) : l));
  const findings: MarkdownFinding[] = [];
  const masked: string[] = new Array<string>(lines.length);
  const isCode: boolean[] = new Array<boolean>(lines.length).fill(false);

  const fmEnd = frontmatterEnd(lines);
  for (let i = 0; i < fmEnd; i += 1) {
    masked[i] = "";
    isCode[i] = true;
  }

  const comment: CommentState = {
    inComment: false,
    openLine: 0,
    openColumn: 0,
  };
  let fence: OpenFence | null = null;

  for (let i = fmEnd; i < lines.length; i += 1) {
    const raw = lines[i];
    if (fence) {
      const stripped = raw.slice((QUOTE_PREFIX_RE.exec(raw)?.[0] ?? "").length);
      const close = CLOSING_FENCE_RE.exec(stripped);
      if (
        close &&
        close[1][0] === fence.char &&
        close[1].length >= fence.length
      ) {
        fence = null;
      }
      masked[i] = "";
      isCode[i] = true;
      continue;
    }
    if (!comment.inComment && (raw.includes("```") || raw.includes("~~~"))) {
      const prefixLength = (QUOTE_PREFIX_RE.exec(raw)?.[0] ?? "").length;
      const stripped = raw.slice(prefixLength);
      const open =
        BACKTICK_FENCE_RE.exec(stripped) ?? TILDE_FENCE_RE.exec(stripped);
      if (open) {
        fence = {
          char: open[1][0],
          length: open[1].length,
          line: i,
          column: prefixLength,
        };
        masked[i] = "";
        isCode[i] = true;
        continue;
      }
    }
    masked[i] = maskLine(raw, i, comment);
  }

  if (fence) {
    addFinding(
      findings,
      "FM008",
      fence.line,
      fence.column,
      lines[fence.line].trimEnd().length,
      "This code fence is never closed; everything after it renders as code.",
    );
  }
  if (comment.inComment) {
    addFinding(
      findings,
      "FM007",
      comment.openLine,
      comment.openColumn,
      comment.openColumn + 4,
      "`<!--` is never closed with `-->`; everything after it is hidden as a comment.",
    );
  }

  const tables = scanTables(masked, isCode, findings);
  const tableLine: boolean[] = new Array<boolean>(lines.length).fill(false);
  for (const t of tables) {
    for (let l = t.headerLine; l <= t.endLine; l += 1) tableLine[l] = true;
  }

  scanParagraphTags(masked, isCode, tableLine, findings);
  const panelTables = scanPanels(masked, isCode, tables, findings);
  if (options.iconCatalog) {
    scanFrontmatterIcon(lines, fmEnd, options.iconCatalog, findings);
    scanPanelIcons(lines, masked, panelTables, options.iconCatalog, findings);
  }
  scanLineRules(masked, isCode, findings);

  findings.sort((a, b) => a.line - b.line || a.startColumn - b.startColumn);
  return findings;
}
