/**
 * reporting.ts — renders plugin protocol messages (spec 111) onto VS Code UI
 * surfaces and executes their actions. The host, not the plugin, decides the
 * concrete surface, per harness/docs/DESIGN.md § 8 § Async operation
 * Feedback Decision Rule.
 */

import * as vscode from "vscode";
import type { PluginAction, PluginResultMessage } from "./protocol";
import { flashSuccess } from "../notifications";

function hasUriScheme(target: string): boolean {
  return /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(target);
}

/** Executes a single result action on the user's behalf. Defensive: an
 * unusable target is ignored rather than thrown. */
export async function executeAction(action: PluginAction): Promise<void> {
  const target = action.target?.trim();
  if (!target) return;

  switch (action.kind) {
    case "openFile":
      await vscode.commands.executeCommand(
        "vscode.open",
        vscode.Uri.file(target),
      );
      return;
    case "revealInExplorer":
      await vscode.commands.executeCommand(
        "revealInExplorer",
        vscode.Uri.file(target),
      );
      return;
    case "openExternal": {
      if (hasUriScheme(target)) {
        const uri = vscode.Uri.parse(target);
        // Only http/https/file may be opened externally.
        if (!["http", "https", "file"].includes(uri.scheme)) return;
        await vscode.env.openExternal(uri);
      } else {
        await vscode.env.openExternal(vscode.Uri.file(target));
      }
      return;
    }
    default:
      return;
  }
}

async function showToastWithActions(
  show: (message: string, ...items: string[]) => Thenable<string | undefined>,
  message: string,
  actions: PluginAction[],
): Promise<void> {
  const labels = actions.map((a) => a.label);
  const choice = await show(message, ...labels);
  if (!choice) return;
  const action = actions.find((a) => a.label === choice);
  if (action) await executeAction(action);
}

/**
 * Renders a terminal result. Surface is chosen from status + whether the
 * result carries actions:
 *  - error   → error toast (always)
 *  - warning → warning toast (always)
 *  - success with actions    → info toast with action buttons
 *  - success without actions → transient status-bar confirmation (quiet)
 */
export function renderResult(
  result: PluginResultMessage,
  pluginDisplayName: string,
): void {
  const base = result.message ?? pluginDisplayName;
  const full = result.detail ? `${base} — ${result.detail}` : base;
  const actions = result.actions ?? [];

  if (result.status === "error") {
    void showToastWithActions(
      (m, ...items) => vscode.window.showErrorMessage(m, ...items),
      full,
      actions,
    );
    return;
  }
  if (result.status === "warning") {
    void showToastWithActions(
      (m, ...items) => vscode.window.showWarningMessage(m, ...items),
      full,
      actions,
    );
    return;
  }
  // success
  if (actions.length > 0) {
    void showToastWithActions(
      (m, ...items) => vscode.window.showInformationMessage(m, ...items),
      full,
      actions,
    );
  } else {
    flashSuccess(`${full}`);
  }
}
