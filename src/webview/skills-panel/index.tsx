/**
 * Entry point for the Skills Library panel bundle (spec 157). Reads the init
 * data the host injects (`window.FLOW_SKILLS_INIT`), applies the Flow theme,
 * mounts SkillsLibraryApp into #root, then tells the host it is ready so it
 * sends the first snapshot.
 */

import "./skills-panel.css";
import "../core/mdProse.css";
import "../shared/fonts.css";
import "../shared/codicons.css";
import { createRoot } from "react-dom/client";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import { initFlowTheme } from "../shared/flowTheme";
import { getVscodeApi } from "../utils/vscodeApi";
import { SkillsLibraryApp } from "./SkillsLibraryApp";

declare global {
  interface Window {
    FLOW_SKILLS_INIT?: { theme?: string };
  }
}

initFlowTheme(window.FLOW_SKILLS_INIT?.theme);
// postTypedMessage sends through window.vscode.
const api = getVscodeApi();
if (api) window.vscode = api as NonNullable<Window["vscode"]>;

const container = document.getElementById("root");
if (!container) throw new Error("Flow Skills Library: #root element not found");

createRoot(container).render(<SkillsLibraryApp />);
postTypedMessage(MessageType.SKILLS_READY, {});
