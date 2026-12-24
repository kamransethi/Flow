/**
 * IronCalc (@ironcalc/wasm) Model <-> style-metadata bridge for CSV-backed
 * spreadsheet blocks.
 *
 * Only CSV needs this. A CSV file holds cell text and nothing else, so any
 * styling has to be mapped field by field into a side-channel — which is
 * exactly why .xlsx is now the default sidecar format: an .xlsx workbook
 * crosses the process boundary as IronCalc's own binary format and needs no
 * mapping at all (see src/editor/xlsx/).
 *
 * csvModelBridge.ts is a thin, CSV-specific wrapper around the helpers here.
 */

import { Model, BorderType, type BorderStyle } from "@ironcalc/wasm";
import { columnNameFromIndex } from "../utils/sheetCsv";
import type {
  SerializedBorder,
  SheetCellMeta,
  SheetMeta,
} from "../../shared/types/spreadsheetWorkbook";

export type {
  SerializedBorder,
  SerializedBorderItem,
  SheetCellMeta,
  SheetMeta,
} from "../../shared/types/spreadsheetWorkbook";

// IronCalc's default font color. Skip saving if this is the value.
// Literal on purpose: compared against workbook file data, not rendered.
const DEFAULT_FONT_COLORS = new Set(["FF000000", "000000", "", "#000000"]);
// IronCalc's default font size (pt). Skip saving when unchanged.
// Verified against the actual @ironcalc/wasm 0.8.x engine default (a cell
// with no explicit style reports style.font.sz === 12) — the previous value
// of 13 was never checked against the real engine and silently corrupted
// every fontSize round-trip by exactly 1pt (regression caught once the
// Playwright harness was fixed to actually load real CSS/finish a run).
const DEFAULT_FONT_SIZE = 12;

// ── Color helpers ────────────────────────────────────────────────────────────

/**
 * Normalize a color value we are about to WRITE (always a plain "#RRGGBB" or
 * ARGB-ish string in our own SheetCellMeta shape) to CSS #RRGGBB format
 * before passing to updateRangeStyle(), which expects CSS hex.
 */
export function normColorToHex(color: string): string {
  if (!color) return "";
  if (color.startsWith("#")) return color;
  // 8-char ARGB without hash (e.g. "FFEC5753") → "#EC5753"
  if (color.length === 8) return "#" + color.slice(2);
  // 6-char without hash (e.g. "EC5753") → "#EC5753"
  if (color.length === 6) return "#" + color;
  return color;
}

/**
 * Resolve a color value we are READING from the engine. As of
 * @ironcalc/wasm 0.8.x, `Color` is `string | [number, number] | undefined`
 * (a theme-index/tint pair for theme colors) rather than always a plain
 * string. `Model.resolveColor()` turns either form into a final CSS hex
 * string, returning "" for an absent color.
 */
function resolveEngineColor(
  model: Model,
  color: string | [number, number] | undefined,
): string {
  if (color === undefined) return "";
  try {
    return model.resolveColor(color);
  } catch {
    return typeof color === "string" ? normColorToHex(color) : "";
  }
}

// ── Style application (JSON meta -> Model) ─────────────────────────────────

export function applyStylesToModel(
  model: Model,
  sheet: number,
  meta: SheetMeta,
): void {
  if (meta.frozenRows !== undefined && meta.frozenRows > 0) {
    model.setFrozenRowsCount(sheet, meta.frozenRows);
  }
  if (meta.frozenCols !== undefined && meta.frozenCols > 0) {
    model.setFrozenColumnsCount(sheet, meta.frozenCols);
  }

  if (!meta.cells) return;

  for (const [addr, cellMeta] of Object.entries(meta.cells)) {
    const parsed = parseCellAddress(addr);
    if (!parsed) continue;
    const area = {
      sheet,
      row: parsed.row,
      column: parsed.col,
      width: 1,
      height: 1,
    };

    try {
      if (cellMeta.bold) model.updateRangeStyle(area, "font.b", "true");
      if (cellMeta.italic) model.updateRangeStyle(area, "font.i", "true");
      if (cellMeta.underline) model.updateRangeStyle(area, "font.u", "true");
      if (cellMeta.strike) model.updateRangeStyle(area, "font.strike", "true");
      if (cellMeta.textColor) {
        const c = normColorToHex(cellMeta.textColor);
        if (c) model.updateRangeStyle(area, "font.color", c);
      }
      if (cellMeta.bgColor) {
        // 0.8.x renamed the fill style path from "fill.fg_color" to
        // "fill.color" (CellStyleFill dropped `pattern_type`/`fg_color` in
        // favor of a single `color?: Color` field — see wasm.d.ts).
        const c = normColorToHex(cellMeta.bgColor);
        if (c) model.updateRangeStyle(area, "fill.color", c);
      }
      if (cellMeta.numFmt)
        model.updateRangeStyle(area, "num_fmt", cellMeta.numFmt);
      if (cellMeta.hAlign)
        model.updateRangeStyle(area, "alignment.horizontal", cellMeta.hAlign);
      if (cellMeta.fontSize) {
        const delta = cellMeta.fontSize - DEFAULT_FONT_SIZE;
        if (delta !== 0)
          model.updateRangeStyle(area, "font.size_delta", String(delta));
      }
      if (cellMeta.wrapText)
        model.updateRangeStyle(area, "alignment.wrap_text", "true");
      if (cellMeta.vAlign)
        model.updateRangeStyle(area, "alignment.vertical", cellMeta.vAlign);
      if (cellMeta.border) {
        restoreBorder(model, area, cellMeta.border);
      }
    } catch (err) {
      console.warn(`[Flow] Could not restore styles for cell ${addr}:`, err);
    }
  }
}

function restoreBorder(
  model: Model,
  area: {
    sheet: number;
    row: number;
    column: number;
    width: number;
    height: number;
  },
  border: SerializedBorder,
): void {
  const sides: Array<[keyof SerializedBorder, BorderType]> = [
    ["left", BorderType.Left],
    ["right", BorderType.Right],
    ["top", BorderType.Top],
    ["bottom", BorderType.Bottom],
  ];
  for (const [side, type] of sides) {
    const item = border[side];
    if (item) {
      model.setAreaWithBorder(area, {
        // `style` is a plain string in our own serialized shape but a
        // narrower BorderStyle string-literal enum on the wasm side;
        // the values themselves are the same strings ("thin", "medium", …).
        item: {
          style: item.style as unknown as BorderStyle,
          color: item.color,
        },
        type,
      });
    }
  }
}

// ── Style export (Model -> JSON meta) ───────────────────────────────────────

/**
 * Export formula expressions and cell styles for one sheet to a SheetMeta
 * object. Returns null when the sheet has no formulas, no styles, and no
 * frozen rows/cols.
 */
export function exportSheetMeta(model: Model, sheet: number): SheetMeta | null {
  const { maxRow, maxCol } = getSheetExtent(model, sheet);
  const cells: Record<string, SheetCellMeta> = {};

  for (let r = 1; r <= maxRow; r++) {
    for (let c = 1; c <= maxCol; c++) {
      const cellMeta: SheetCellMeta = {};

      try {
        // 0.8.x wraps the style in ExtendedCellStyle ({ style, icon,
        // data_bar, rating }) to carry conditional-formatting overlays —
        // the plain CellStyle we want is the `.style` field.
        const { style } = model.getCellStyle(sheet, r, c);
        if (style.font.b) cellMeta.bold = true;
        if (style.font.i) cellMeta.italic = true;
        if (style.font.u) cellMeta.underline = true;
        if (style.font.strike) cellMeta.strike = true;
        if (style.font.color !== undefined) {
          const resolved = resolveEngineColor(model, style.font.color);
          if (resolved && !DEFAULT_FONT_COLORS.has(resolved)) {
            cellMeta.textColor = resolved;
          }
        }
        // CellStyleFill no longer has `pattern_type` — presence of `color`
        // alone now indicates an active fill.
        if (style.fill.color !== undefined) {
          const resolved = resolveEngineColor(model, style.fill.color);
          if (resolved) cellMeta.bgColor = resolved;
        }
        if (
          style.num_fmt &&
          style.num_fmt !== "" &&
          style.num_fmt !== "general" &&
          style.num_fmt !== "@"
        ) {
          cellMeta.numFmt = style.num_fmt;
        }
        if (
          style.alignment?.horizontal &&
          style.alignment.horizontal !== "general"
        ) {
          cellMeta.hAlign = style.alignment.horizontal;
        }
        if (style.font.sz && style.font.sz !== DEFAULT_FONT_SIZE) {
          cellMeta.fontSize = style.font.sz;
        }
        if (style.alignment?.wrap_text) {
          cellMeta.wrapText = true;
        }
        if (
          style.alignment?.vertical &&
          style.alignment.vertical !== "bottom"
        ) {
          cellMeta.vAlign = style.alignment.vertical;
        }
        const border = serializeBorder(model, style.border);
        if (border) cellMeta.border = border;
      } catch {
        // getCellStyle may throw for empty cells on some IronCalc versions — skip
      }

      if (Object.keys(cellMeta).length > 0) {
        const addr = `${columnNameFromIndex(c - 1)}${r}`;
        cells[addr] = cellMeta;
      }
    }
  }

  const frozenRows = model.getFrozenRowsCount(sheet);
  const frozenCols = model.getFrozenColumnsCount(sheet);

  const meta: SheetMeta = {};
  if (Object.keys(cells).length > 0) meta.cells = cells;
  if (frozenRows > 0) meta.frozenRows = frozenRows;
  if (frozenCols > 0) meta.frozenCols = frozenCols;

  return Object.keys(meta).length > 0 ? meta : null;
}

function isBorderItemSet(item: { style: string }): boolean {
  return !!item.style && item.style !== "none" && item.style !== "";
}

function serializeBorder(
  model: Model,
  border:
    | {
        left?: { style: string; color?: string | [number, number] };
        right?: { style: string; color?: string | [number, number] };
        top?: { style: string; color?: string | [number, number] };
        bottom?: { style: string; color?: string | [number, number] };
        diagonal?: { style: string; color?: string | [number, number] };
      }
    | undefined,
): SerializedBorder | undefined {
  if (!border) return undefined;
  const result: SerializedBorder = {};
  if (border.left && isBorderItemSet(border.left))
    result.left = {
      style: border.left.style,
      color: resolveEngineColor(model, border.left.color),
    };
  if (border.right && isBorderItemSet(border.right))
    result.right = {
      style: border.right.style,
      color: resolveEngineColor(model, border.right.color),
    };
  if (border.top && isBorderItemSet(border.top))
    result.top = {
      style: border.top.style,
      color: resolveEngineColor(model, border.top.color),
    };
  if (border.bottom && isBorderItemSet(border.bottom))
    result.bottom = {
      style: border.bottom.style,
      color: resolveEngineColor(model, border.bottom.color),
    };
  return Object.keys(result).length > 0 ? result : undefined;
}

// ── Extent scanning ──────────────────────────────────────────────────────────

export function getSheetExtent(
  model: Model,
  sheet: number,
): { maxRow: number; maxCol: number } {
  let maxRow = 0;
  let maxCol = 0;

  for (let c = 1; c <= 500; c++) {
    const rows = model.getRowsWithData(sheet, c);
    if (rows.length === 0) {
      if (c > maxCol + 10) break;
      continue;
    }
    maxCol = Math.max(maxCol, c);
    for (const r of Array.from(rows)) {
      maxRow = Math.max(maxRow, r);
    }
  }

  return { maxRow, maxCol };
}

export function parseCellAddress(
  addr: string,
): { row: number; col: number } | null {
  const match = addr.match(/^([A-Z]+)(\d+)$/);
  if (!match || !match[1] || !match[2]) return null;
  const colStr = match[1];
  const row = parseInt(match[2], 10);
  let col = 0;
  for (let i = 0; i < colStr.length; i++) {
    col = col * 26 + (colStr.charCodeAt(i) - 64);
  }
  return { row, col };
}
