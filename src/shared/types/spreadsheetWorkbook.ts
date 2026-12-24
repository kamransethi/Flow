/**
 * Style metadata for CSV-backed spreadsheet blocks.
 *
 * A CSV file stores cell text only, so styling a CSV-backed block requires
 * mapping each style field into this side-channel shape by hand (see
 * src/webview/spreadsheet-panel/workbookModelBridge.ts).
 *
 * .xlsx-backed blocks deliberately do NOT use any of this: an .xlsx workbook
 * crosses the extension-host/webview boundary as IronCalc's own binary
 * format, which IronCalc itself serializes and hydrates, so every style it
 * models survives without a hand-written contract.
 */

export interface SerializedBorderItem {
  style: string;
  color: string;
}

export interface SerializedBorder {
  left?: SerializedBorderItem;
  right?: SerializedBorderItem;
  top?: SerializedBorderItem;
  bottom?: SerializedBorderItem;
}

/** Per-cell style metadata for a CSV-backed sheet. */
export interface SheetCellMeta {
  bold?: true;
  italic?: true;
  underline?: true;
  strike?: true;
  textColor?: string;
  bgColor?: string;
  numFmt?: string;
  hAlign?: string;
  fontSize?: number;
  wrapText?: true;
  vAlign?: string;
  border?: SerializedBorder;
}

/** Single-sheet style/structure metadata. */
export interface SheetMeta {
  cells?: Record<string, SheetCellMeta>;
  frozenRows?: number;
  frozenCols?: number;
}
