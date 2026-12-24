/**
 * Shared user-facing error reporting for .xlsx operations.
 *
 * Every entry point that touches an .xlsx file (embedded block autosave,
 * sidecar creation, the full-screen panel, the standalone custom editor) can
 * hit the same two failures, and they need the same treatment everywhere —
 * previously only the panel handled the engine-unavailable case, so the other
 * paths would have nagged on every keystroke-triggered save.
 */

import * as vscode from "vscode";
import { XlsxEngineUnavailableError } from "./xlsxHost";

const STATE_KEY_XLSX_BINDING_WARNING_DISMISSED =
  "flow.xlsx.nativeBindingWarningDismissed";

/**
 * Shows the .xlsx-unavailable error, unless the user already dismissed it
 * for good via "Don't show again" — this is a systemic, non-actionable-by-
 * the-user condition (the Excel engine failed to load on this machine), so
 * unlike other .xlsx errors it would otherwise nag on every single
 * open/save attempt.
 */
async function reportEngineUnavailable(
  context: vscode.ExtensionContext,
  err: XlsxEngineUnavailableError,
): Promise<void> {
  if (
    context.globalState.get(STATE_KEY_XLSX_BINDING_WARNING_DISMISSED, false)
  ) {
    return;
  }
  const choice = await vscode.window.showErrorMessage(
    `Flow: ${err.message}`,
    "OK",
    "Don't show again",
  );
  if (choice === "Don't show again") {
    await context.globalState.update(
      STATE_KEY_XLSX_BINDING_WARNING_DISMISSED,
      true,
    );
  }
}

/**
 * Reports any .xlsx failure. `action` completes the sentence
 * "Flow: could not <action>" (e.g. "open this Excel file").
 */
export function reportXlsxError(
  context: vscode.ExtensionContext,
  err: unknown,
  action: string,
): void {
  if (err instanceof XlsxEngineUnavailableError) {
    void reportEngineUnavailable(context, err);
    return;
  }
  void vscode.window.showErrorMessage(
    `Flow: could not ${action} — ${String(err)}`,
  );
}
