/** Entry point for the Flow Sheets webview bundle (spec 231). */
import "./sheet-panel.css";
import "../shared/codicons.css";
import { createRoot } from "react-dom/client";
import { SheetApp } from "./SheetApp";
import { FONT_STACKS } from "../shared/fontStacks";
import { initFlowTheme } from "../shared/flowTheme";
import { getVscodeApi } from "../utils/vscodeApi";

declare global {
  interface Window {
    FLOW_SHEETS_INIT?: {
      title?: string;
      theme?: string;
      fontCode?: string;
    };
  }
}

const init = window.FLOW_SHEETS_INIT ?? {};
const theme = init.theme ?? "light";
const wasmUri = window.FLOW_WASM_URI ?? "";

initFlowTheme(theme);
const api = getVscodeApi();
if (api) window.vscode = api as NonNullable<Window["vscode"]>;
if (init.fontCode && FONT_STACKS[init.fontCode]) {
  document.documentElement.style.setProperty(
    "--font-code",
    FONT_STACKS[init.fontCode],
  );
}

const container = document.getElementById("root");
if (!container) throw new Error("Flow Sheets: #root element not found");

createRoot(container).render(
  <SheetApp
    wasmUri={wasmUri}
    theme={theme}
    title={init.title ?? "Flow Sheets"}
  />,
);
