/**
 * Entry point of the HTML outline panel bundle (`dist/html-outline-panel.js`,
 * spec 158). Reads the init block injected by htmlOutlinePanelHtml.ts.
 */
import "./html-outline-panel.css";
import "../shared/fonts.css";
import { createRoot } from "react-dom/client";
import { initFlowTheme } from "../shared/flowTheme";
import { getVscodeApi } from "../utils/vscodeApi";
import { HtmlOutlineApp } from "./HtmlOutlineApp";

declare global {
  interface Window {
    FLOW_HTML_OUTLINE_INIT: { title: string; theme: string };
  }
}

const init = window.FLOW_HTML_OUTLINE_INIT;
initFlowTheme(init.theme);

const api = getVscodeApi();
if (api) window.vscode = api as NonNullable<Window["vscode"]>;

const root = document.getElementById("root");
if (!root) throw new Error("Flow outline panel: #root element not found");
createRoot(root).render(<HtmlOutlineApp title={init.title} />);
