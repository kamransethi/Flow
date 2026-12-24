/** Standalone spreadsheet custom editor messages (spec 196). */

export const SPREADSHEET_MESSAGE_TYPES = {
  /** Standalone file editor: the model changed and the file is now dirty. */
  SPREADSHEET_DOCUMENT_CHANGED: "spreadsheetDocumentChanged",
  /** Standalone file editor: retry opening the file from the error page. */
  SPREADSHEET_PANEL_RETRY: "spreadsheetPanelRetry",
} as const;

export type SpreadsheetWebviewToHostPayloads = {
  [SPREADSHEET_MESSAGE_TYPES.SPREADSHEET_DOCUMENT_CHANGED]: {
    csv: string;
    meta: Record<string, unknown> | null;
    format?: "csv" | "tsv" | "xlsx";
    icBase64?: string | null;
  };
  [SPREADSHEET_MESSAGE_TYPES.SPREADSHEET_PANEL_RETRY]: Record<string, never>;
};
