/**
 * Entry point for the Flow Home sidebar bundle (spec 160). Reads the init
 * data the host injects (`window.FLOW_HOME_INIT`), applies the Flow theme,
 * mounts FlowHomeApp into #root, then tells the host it is ready so it sends
 * the first snapshot.
 */

import "./home-panel.css";
import "../shared/fonts.css";
import "../shared/codicons.css";
import { createRoot } from "react-dom/client";
import { initFlowTheme, initVsCodeTheme } from "../shared/flowTheme";
import { getVscodeApi } from "../utils/vscodeApi";
import { FlowHomeApp } from "./FlowHomeApp";
import { homeReady } from "./homeActions";

declare global {
  interface Window {
    FLOW_HOME_INIT?: { theme?: string; source?: string; section?: string };
  }
}

// "vscode" (default) follows the VS Code color theme; "flow" the Flow theme.
if (window.FLOW_HOME_INIT?.source === "flow") {
  initFlowTheme(window.FLOW_HOME_INIT.theme);
} else {
  initVsCodeTheme();
}
// postTypedMessage sends through window.vscode.
const api = getVscodeApi();
if (api) window.vscode = api as NonNullable<Window["vscode"]>;

const container = document.getElementById("root");
if (!container) throw new Error("Flow Home: #root element not found");

createRoot(container).render(<FlowHomeApp />);
homeReady();
