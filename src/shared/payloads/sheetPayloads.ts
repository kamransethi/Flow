/** Flow Sheets panel messages and snapshot payloads (spec 231). */
import type { GraphPropertyKind, GraphPropertyValue } from "../propertyTypes";

export const SHEET_MESSAGE_TYPES = {
  SHEET_READY: "sheetReady",
  SHEET_RELOAD: "sheetReload",
  SHEET_SNAPSHOT: "sheetSnapshot",
  SHEET_APPLY: "sheetApply",
  SHEET_APPLY_RESULT: "sheetApplyResult",
  SHEET_UNDO: "sheetUndo",
  SHEET_UNDO_RESULT: "sheetUndoResult",
  SHEET_OPEN_NOTE: "sheetOpenNote",
  SHEET_EXPORT_SNAPSHOT: "sheetExportSnapshot",
  SHEET_EXPORT_RESULT: "sheetExportResult",
} as const;

export type SheetPresetId =
  | "team"
  | "mine"
  | "needs-my-decision"
  | "blocked"
  | "due-this-week"
  | "unassigned";

export interface SheetColumn {
  key: string;
  label: string;
  kind: GraphPropertyKind | "derived";
  editable: boolean;
  derived: boolean;
  options?: string[];
  width: number;
}

export interface SheetRow {
  path: string;
  title: string;
  mtimeMs: number;
  values: Record<string, GraphPropertyValue>;
  linkCount: number;
}

export interface SheetSnapshot {
  columns: SheetColumn[];
  rows: SheetRow[];
  /** Normalised sheet identity, or null when unresolved (defaults to Team). */
  me: string | null;
  generatedAt: string;
  /** Present when the host could not build a snapshot. */
  error?: string;
}

export interface SheetCellChange {
  notePath: string;
  key: string;
  value: GraphPropertyValue;
  expectedMtime: number;
}

export interface SheetCellResult {
  notePath: string;
  key: string;
  ok: boolean;
  conflict?: boolean;
  invalid?: boolean;
  error?: string;
  reason?: string;
  mtimeMs?: number;
}

export interface SheetSummary {
  notesChanged: number;
  cellsUpdated: number;
  invalidValuesReverted: number;
  conflictsStopped: number;
  errors: number;
  message: string;
}

export interface SheetApplyResult {
  results: SheetCellResult[];
  summary: SheetSummary;
  canUndo: boolean;
}

export interface SheetUndoResult {
  ok: boolean;
  conflict?: boolean;
  message: string;
  canUndo: boolean;
}

export interface SheetExportPayload {
  csv: string;
  filename: string;
}

export interface SheetExportResult {
  saved: boolean;
  path?: string;
  error?: string;
}

export type SheetWebviewToHostPayloads = {
  [SHEET_MESSAGE_TYPES.SHEET_READY]: Record<string, never>;
  [SHEET_MESSAGE_TYPES.SHEET_RELOAD]: Record<string, never>;
  [SHEET_MESSAGE_TYPES.SHEET_APPLY]: { changes: SheetCellChange[] };
  [SHEET_MESSAGE_TYPES.SHEET_UNDO]: Record<string, never>;
  [SHEET_MESSAGE_TYPES.SHEET_OPEN_NOTE]: { path: string };
  [SHEET_MESSAGE_TYPES.SHEET_EXPORT_SNAPSHOT]: SheetExportPayload;
};

export type SheetHostToWebviewPayloads = {
  [SHEET_MESSAGE_TYPES.SHEET_SNAPSHOT]: SheetSnapshot;
  [SHEET_MESSAGE_TYPES.SHEET_APPLY_RESULT]: SheetApplyResult;
  [SHEET_MESSAGE_TYPES.SHEET_UNDO_RESULT]: SheetUndoResult;
  [SHEET_MESSAGE_TYPES.SHEET_EXPORT_RESULT]: SheetExportResult;
};
