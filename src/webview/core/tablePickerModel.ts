/**
 * Size model for the grid-hover table picker (UX review 6.9, E-18; spec 127
 * L7). Pure: no DOM. `uiDomTablePicker.ts` renders it; the dialog and the
 * slash command share `DEFAULT_TABLE_SIZE`, so every entry point starts at
 * the same size.
 */

/** Rows and columns, header row included in `rows`. */
export interface TableSize {
  rows: number;
  cols: number;
}

/** Cells per side of the picker grid. Bigger tables use "Custom size…". */
export const TABLE_PICKER_GRID = 8;

/** The one default table size, used by every insert entry point. */
export const DEFAULT_TABLE_SIZE: Readonly<TableSize> = Object.freeze({
  rows: 3,
  cols: 3,
});

const clamp = (n: number) => Math.min(Math.max(n, 1), TABLE_PICKER_GRID);

/** Readout under the grid: columns × rows, as in word processors. */
export function formatTableSize(size: TableSize): string {
  return `${size.cols} × ${size.rows}`;
}

/** Accessible name for a size, e.g. "4 columns by 3 rows". */
export function describeTableSize(size: TableSize): string {
  const cols = `${size.cols} ${size.cols === 1 ? "column" : "columns"}`;
  const rows = `${size.rows} ${size.rows === 1 ? "row" : "rows"}`;
  return `${cols} by ${rows}`;
}

/** True when the 1-based cell (row, col) lies inside `size`. */
export function isCellInSize(
  row: number,
  col: number,
  size: TableSize,
): boolean {
  return row <= size.rows && col <= size.cols;
}

/**
 * The size after a navigation key, clamped to the grid; `null` for a key the
 * picker does not handle. Arrows step one cell, Home/End jump to the first or
 * last column, PageUp/PageDown to the first or last row.
 */
export function tableSizeFromKey(
  size: TableSize,
  key: string,
): TableSize | null {
  const { rows, cols } = size;
  switch (key) {
    case "ArrowRight":
      return { rows, cols: clamp(cols + 1) };
    case "ArrowLeft":
      return { rows, cols: clamp(cols - 1) };
    case "ArrowDown":
      return { rows: clamp(rows + 1), cols };
    case "ArrowUp":
      return { rows: clamp(rows - 1), cols };
    case "Home":
      return { rows, cols: 1 };
    case "End":
      return { rows, cols: TABLE_PICKER_GRID };
    case "PageUp":
      return { rows: 1, cols };
    case "PageDown":
      return { rows: TABLE_PICKER_GRID, cols };
    default:
      return null;
  }
}
