/**
 * CSV ↔ IronCalc Model bridge for Flow spreadsheet blocks.
 * Ported and simplified from Tolaria's sheetWorkbook.ts (MIT License).
 * Single-sheet only — no wikilinks, no external refs.
 *
 * Storage contract:
 *   CSV  — raw cell content: literal values AND formula text (e.g. "=A2*1.1")
 *          unchanged, so the file is a plain, Excel-openable CSV.
 *   meta — cell styles and frozen rows/cols only. No formula data — a
 *          formula cell's content IS its formula, nothing else to track.
 *
 * This is now a thin CSV-specific wrapper around workbookModelBridge.ts,
 * which holds the style-mapping logic shared with the .xlsx bridge
 * (src/editor/xlsx/xlsxHost.ts + the multi-sheet helpers below it).
 */

import { Model } from "@ironcalc/wasm";
import {
  parseCsvRows,
  serializeCsvRows,
  type CsvDelimiter,
} from "../utils/sheetCsv";
import {
  applyStylesToModel,
  exportSheetMeta,
  getSheetExtent,
} from "./workbookModelBridge";

export type {
  SheetCellMeta,
  SheetMeta,
} from "../../shared/types/spreadsheetWorkbook";
import type { SheetMeta } from "../../shared/types/spreadsheetWorkbook";

const SHEET_INDEX = 0;

// ── Import ────────────────────────────────────────────────────────────────────

/**
 * Build a fresh IronCalc Model from CSV. Formulas are plain cell text
 * (e.g. "=A2*1.1") — setUserInput recognizes a leading "=" as a formula
 * on its own, so a single pass over the CSV rows is sufficient. Styles in
 * meta are applied after evaluation.
 */
export function buildModelFromCsv(
  csv: string,
  meta?: SheetMeta | null,
  delimiter: CsvDelimiter = ",",
): Model {
  // "en" locale's own FmtSettings already default currency to USD
  // ("$"#,##0.00) — "en-US" is not a supported IronCalc locale (see
  // Model.getSupportedLocales()). The toolbar's "Format as Euro" quick
  // button is a separate, hardcoded shortcut in IronCalc's own UI that
  // always applies €, independent of locale — a native IronCalc quirk,
  // not something this bridge can configure around.
  const model = new Model("Flow Spreadsheet", "en", "UTC", "en");

  model.pauseEvaluation();

  if (csv.trim()) {
    const rows = parseCsvRows(csv, delimiter);
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      if (!row) continue;
      for (let c = 0; c < row.length; c++) {
        const value = row[c];
        if (value === undefined || value === "") continue;
        model.setUserInput(SHEET_INDEX, r + 1, c + 1, value);
      }
    }
  }

  model.resumeEvaluation();
  model.evaluate();

  // Apply styles after evaluation — they don't affect computation.
  if (meta) {
    applyStylesToModel(model, SHEET_INDEX, meta);
  }

  return model;
}

// ── Export ────────────────────────────────────────────────────────────────────

/**
 * Export the model to a CSV string containing the RAW cell content for
 * every cell — a formula cell's content is its formula text (e.g.
 * "=SUM(B2:D2)"), unchanged, so the file is a plain CSV that Excel's own
 * CSV import recognizes as live formulas. There is no separate
 * "computed value in the file, formula in metadata" split any more.
 */
export function exportCsvFromModel(
  model: Model,
  delimiter: CsvDelimiter = ",",
): string {
  const { maxRow, maxCol } = getSheetExtent(model, SHEET_INDEX);
  if (maxRow === 0 || maxCol === 0) return "";

  const result: string[][] = [];
  for (let r = 1; r <= maxRow; r++) {
    const row: string[] = [];
    for (let c = 1; c <= maxCol; c++) {
      row.push(model.getCellContent(SHEET_INDEX, r, c));
    }
    result.push(row);
  }

  return serializeCsvRows(result, delimiter);
}

/**
 * Export formula expressions and cell styles to a SheetMeta object.
 * Returns null when the sheet has no formulas, no styles, and no frozen rows/cols.
 */
export function exportMetaFromModel(model: Model): SheetMeta | null {
  return exportSheetMeta(model, SHEET_INDEX);
}
