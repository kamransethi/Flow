/**
 * Entry point for the Flow Spreadsheet Panel React bundle.
 * Reads init data injected by the host (see spreadsheetPanelHtml.ts) via
 * window globals, then mounts SpreadsheetApp into #root.
 */

// spreadsheet-panel.css also brings in @ironcalc/workbook's own stylesheet
// (widgets layer). Without it the toolbar has no layout/sizing CSS at all.
import "./spreadsheet-panel.css";
import "../shared/codicons.css";
import { createRoot } from "react-dom/client";
import { SpreadsheetApp } from "./SpreadsheetApp";
import { type SheetMeta } from "./csvModelBridge";
import { FONT_STACKS } from "../shared/fontStacks";
import { initFlowTheme } from "../shared/flowTheme";
import { getVscodeApi } from "../utils/vscodeApi";

declare global {
  interface Window {
    FLOW_SHEET_INIT: {
      csv: string;
      meta: Record<string, unknown> | null;
      format?: "csv" | "tsv" | "xlsx";
      /** Base64 IronCalc ic bytes, for format "xlsx" only. */
      icBase64?: string | null;
      requestId: string;
      /** True when editing a file directly (Explorer), not a block's sidecar. */
      standalone?: boolean;
      title?: string;
      theme: string;
      fontCode?: string;
      /** Present when the host could not read the file; renders Retry. */
      error?: string;
    };
  }
}

const {
  csv,
  meta: rawMeta,
  format,
  icBase64,
  requestId,
  standalone,
  title,
  theme,
  fontCode,
  error: loadError,
} = window.FLOW_SHEET_INIT;
const meta = rawMeta as SheetMeta | null;
const wasmUri = window.FLOW_WASM_URI ?? "";

// Apply theme and fonts before React renders to prevent flash
initFlowTheme(theme);
const api = getVscodeApi();
if (api) window.vscode = api as NonNullable<Window["vscode"]>;
if (fontCode && FONT_STACKS[fontCode]) {
  document.documentElement.style.setProperty(
    "--font-code",
    FONT_STACKS[fontCode],
  );
}

const container = document.getElementById("root");
if (!container)
  throw new Error("Flow Spreadsheet Panel: #root element not found");

createRoot(container).render(
  <SpreadsheetApp
    csv={csv}
    meta={meta}
    format={format}
    icBase64={icBase64 ?? null}
    requestId={requestId}
    standalone={standalone ?? false}
    title={title}
    wasmUri={wasmUri}
    theme={theme}
    loadError={loadError}
  />,
);
