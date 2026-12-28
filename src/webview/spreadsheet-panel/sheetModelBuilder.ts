/**
 * Builds the ephemeral IronCalc model for Flow Sheets from a typed snapshot.
 * The workbook is never saved: every preset/sort/write regenerates from the
 * index snapshot.
 */
import { Model } from "@ironcalc/workbook";
import type {
  SheetColumn,
  SheetRow,
} from "../../shared/payloads/sheetPayloads";
import { dateToExcelSerial, sheetCellText } from "../../shared/sheetModel";

export interface SheetColors {
  headerBg: string;
  headerFg: string;
  blockedBg: string;
  doneBg: string;
  unassignedBg: string;
  highPriorityBg: string;
  dangerFg: string;
  successFg: string;
  warningFg: string;
  readOnlyBg: string;
}

const SHEET_INDEX = 0;

function columnLetter(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function isNumericInput(value: unknown): boolean {
  return typeof value === "number" && Number.isFinite(value);
}

function safeTextInput(value: string): string {
  return value.startsWith("=") ? `'${value}` : value;
}

function cellInputFor(column: SheetColumn, row: SheetRow): string {
  if (column.key === "title") return safeTextInput(row.title);
  if (column.key === "links") return String(row.linkCount);
  const raw = row.values[column.key];
  if (column.key === "due" && typeof raw === "string") {
    const serial = dateToExcelSerial(raw);
    if (Number.isFinite(serial)) return String(serial);
  }
  if (column.key === "priority" && isNumericInput(raw)) return String(raw);
  if (column.key === "owner" && sheetCellText(column, row) === "Unassigned") {
    return "Unassigned";
  }
  if (typeof raw === "boolean") return raw ? "TRUE" : "FALSE";
  if (isNumericInput(raw)) return String(raw);
  return safeTextInput(sheetCellText(column, row));
}

function styleCell(
  model: Model,
  row: number,
  column: number,
  path: string,
  value: string,
): void {
  model.updateRangeStyle(
    { sheet: SHEET_INDEX, row, column, width: 1, height: 1 },
    path,
    value,
  );
}

function applyConditionalFormatting(
  model: Model,
  columns: readonly SheetColumn[],
  rowCount: number,
  colors: SheetColors,
): void {
  if (rowCount <= 0) return;
  const lastRow = rowCount + 1;
  const colIndex = (key: string): number =>
    columns.findIndex((column) => column.key === key);
  const statusCol = colIndex("status");
  const priorityCol = colIndex("priority");
  const ownerCol = colIndex("owner");

  if (statusCol >= 0) {
    const letter = columnLetter(statusCol);
    const range = `${letter}2:${letter}${lastRow}`;
    model.addConditionalFormatting(SHEET_INDEX, range, {
      type: "Formula",
      formula: `$${letter}2="Blocked"`,
      format: {
        font: { b: true, color: colors.dangerFg },
        fill: { color: colors.blockedBg },
      },
      stop_if_true: true,
    });
    model.addConditionalFormatting(SHEET_INDEX, range, {
      type: "Formula",
      formula: `$${letter}2="Done"`,
      format: {
        font: { b: true, color: colors.successFg },
        fill: { color: colors.doneBg },
      },
      stop_if_true: true,
    });
  }
  if (ownerCol >= 0) {
    const letter = columnLetter(ownerCol);
    model.addConditionalFormatting(
      SHEET_INDEX,
      `${letter}2:${letter}${lastRow}`,
      {
        type: "Formula",
        formula: `$${letter}2="Unassigned"`,
        format: {
          font: { b: true, color: colors.warningFg },
          fill: { color: colors.unassignedBg },
        },
        stop_if_true: true,
      },
    );
  }
  if (priorityCol >= 0) {
    const letter = columnLetter(priorityCol);
    model.addConditionalFormatting(
      SHEET_INDEX,
      `${letter}2:${letter}${lastRow}`,
      {
        type: "Formula",
        formula: `AND(ISNUMBER($${letter}2),$${letter}2<=1)`,
        format: {
          font: { b: true, color: colors.dangerFg },
          fill: { color: colors.highPriorityBg },
        },
        stop_if_true: true,
      },
    );
  }
}

export function buildSheetModel(
  rows: readonly SheetRow[],
  columns: readonly SheetColumn[],
  colors: SheetColors,
): Model {
  const model = new Model("Flow Sheets", "en", "UTC", "en");
  model.pauseEvaluation();

  columns.forEach((column, index) => {
    const col = index + 1;
    model.setUserInput(SHEET_INDEX, 1, col, column.label);
    styleCell(model, 1, col, "font.b", "true");
    if (colors.headerBg)
      styleCell(model, 1, col, "fill.color", colors.headerBg);
    if (colors.headerFg)
      styleCell(model, 1, col, "font.color", colors.headerFg);
    model.setColumnsWidth(SHEET_INDEX, col, col, column.width);
  });

  const readonlyCols = columns
    .map((column, index) => ({ column, index: index + 1 }))
    .filter(({ column }) => column.derived);
  if (colors.readOnlyBg && rows.length > 0) {
    for (const { index } of readonlyCols) {
      const area = {
        sheet: SHEET_INDEX,
        row: 2,
        column: index,
        width: 1,
        height: rows.length,
      };
      model.updateRangeStyle(area, "fill.color", colors.readOnlyBg);
      if (colors.headerFg) {
        model.updateRangeStyle(area, "font.color", colors.headerFg);
      }
    }
  }

  const dueIndex = columns.findIndex((column) => column.key === "due");
  const priorityIndex = columns.findIndex(
    (column) => column.key === "priority",
  );
  const ownerIndex = columns.findIndex((column) => column.key === "owner");
  let hasDate = false;
  let hasPriorityNumber = false;

  rows.forEach((row, rowIndex) => {
    const modelRow = rowIndex + 2;
    columns.forEach((column, colIndex) => {
      const input = cellInputFor(column, row);
      if (input === "") return;
      const raw = row.values[column.key];
      if (column.key === "due" && typeof raw === "string") hasDate = true;
      if (column.key === "priority" && isNumericInput(raw)) {
        hasPriorityNumber = true;
      }
      model.setUserInput(SHEET_INDEX, modelRow, colIndex + 1, input);
    });
    if (ownerIndex >= 0) {
      // Owner is always given explicit text when unassigned (non-colour cue).
      // Empty assigned-owner rows stay blank.
    }
  });

  if (rows.length > 0) {
    if (dueIndex >= 0 && hasDate) {
      model.updateRangeStyle(
        {
          sheet: SHEET_INDEX,
          row: 2,
          column: dueIndex + 1,
          width: 1,
          height: rows.length,
        },
        "num_fmt",
        "yyyy-mm-dd",
      );
    }
    if (priorityIndex >= 0 && hasPriorityNumber) {
      model.updateRangeStyle(
        {
          sheet: SHEET_INDEX,
          row: 2,
          column: priorityIndex + 1,
          width: 1,
          height: rows.length,
        },
        "num_fmt",
        '"P"0',
      );
    }
  }

  model.setFrozenRowsCount(SHEET_INDEX, 1);
  if (columns.length > 0) model.setFrozenColumnsCount(SHEET_INDEX, 1);
  applyConditionalFormatting(model, columns, rows.length, colors);

  model.resumeEvaluation();
  model.evaluate();
  return model;
}

export function resolveSheetColors(root: Element): SheetColors {
  const style = getComputedStyle(root);
  const token = (name: string): string => {
    const raw = style.getPropertyValue(name).trim();
    if (!raw || raw.startsWith("var(")) return "";
    return raw;
  };
  // IronCalc accepts opaque CSS hex; blend translucent tokens onto the surface.
  const bg = /^#[0-9a-f]{6}$/i.test(token("--color-bg"))
    ? token("--color-bg")
    : "";
  const bgRgb = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(bg);
  const base = bgRgb
    ? [parseInt(bgRgb[1], 16), parseInt(bgRgb[2], 16), parseInt(bgRgb[3], 16)]
    : [255, 255, 255];
  const blend = (parts: number[], alpha: number): string => {
    const mixed = [0, 1, 2].map((i) =>
      Math.round(parts[i] * alpha + base[i] * (1 - alpha)),
    );
    return `#${mixed.map((n) => n.toString(16).padStart(2, "0")).join("")}`;
  };
  const toHex = (value: string): string => {
    if (/^#[0-9a-f]{6}$/i.test(value)) return value;
    const hex3 = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(value);
    if (hex3) {
      return `#${hex3[1]}${hex3[1]}${hex3[2]}${hex3[2]}${hex3[3]}${hex3[3]}`;
    }
    const hex8 =
      /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value);
    if (hex8) {
      return blend(
        [parseInt(hex8[1], 16), parseInt(hex8[2], 16), parseInt(hex8[3], 16)],
        parseInt(hex8[4], 16) / 255,
      );
    }
    const match = /^rgba?\(([^)]+)\)$/i.exec(value);
    if (!match) return "";
    const parts = match[1].split(",").map((p) => Number(p.trim()));
    if (
      parts.length < 3 ||
      parts.slice(0, 3).some((n) => !Number.isFinite(n))
    ) {
      return "";
    }
    const alpha = parts.length > 3 && Number.isFinite(parts[3]) ? parts[3] : 1;
    return blend(parts, alpha);
  };
  return {
    headerBg: toHex(token("--color-bg-sidebar")),
    headerFg: toHex(token("--color-fg")),
    blockedBg: toHex(token("--color-danger-subtle")),
    doneBg: toHex(token("--accent-green-light")),
    unassignedBg: toHex(token("--accent-yellow-light")),
    highPriorityBg: toHex(token("--color-danger-subtle")),
    dangerFg: toHex(token("--color-danger")),
    successFg: toHex(token("--color-success")),
    warningFg: toHex(token("--color-warning")),
    readOnlyBg: toHex(token("--color-bg-subtle")),
  };
}
