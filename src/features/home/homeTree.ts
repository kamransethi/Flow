/**
 * homeTree.ts — the plain `HomeNode` row model the Flow Home builders return
 * (spec 125, review 6.5), and the Home view id.
 */

import type * as vscode from "vscode";

/** The single Flow Home webview view (spec 160). Lives here so low layers can import it without a cycle. */
export const FLOW_HOME_VIEW_ID = "flow.view.home";

export interface HomeNode {
  /** Stable id, so VS Code keeps expansion and selection across refreshes. */
  id: string;
  label: string;
  /** One line of state, shown dimmed after the label. */
  description?: string;
  tooltip?: string;
  /** Codicon id, e.g. "pass" or "loading~spin". */
  icon?: string;
  /** Theme colour id for the icon, e.g. "charts.green". */
  iconColor?: string;
  command?: vscode.Command;
  contextValue?: string;
  children?: HomeNode[];
  expanded?: boolean;
}
