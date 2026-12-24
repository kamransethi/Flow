/**
 * @file notifications.ts — shared extension-host notification helpers.
 *
 * One place that encodes the terminal-outcome half of the Async Operation
 * Feedback Decision Rule (see harness/docs/DESIGN.md § 8). Intermediate
 * progress belongs in the status bar (`createStatusBarProgress` in ./statusBarProgress.ts); the terminal
 * success/error toast — and any modal confirmation — goes through here so the
 * wording, action-button, and modality conventions can't silently drift per
 * call site.
 *
 * These are deliberately thin wrappers over `vscode.window.show*Message`, not a
 * new abstraction: they exist to (a) give the documented success-with-actions
 * pattern a real, greppable name, and (b) fold the repeated
 * `{ modal: true }, "X"` + `choice === "X"` confirmation dance into a single
 * boolean-returning call that satisfies the Modal Confirmation Parity Rule.
 */

import * as vscode from "vscode";
import { toErrorMessage } from "../shared/errorUtils";
import { publishSuccessFlash } from "./successFlash";

/**
 * Show a success toast that offers follow-up actions (e.g. "Open",
 * "Show in Folder"). Resolves to the label the user clicked, or `undefined`
 * if they dismissed it. Pass no actions for a plain informational toast.
 *
 * Reference call site: `exportDocument` in `documentExport.ts`.
 */
export function showSuccessWithActions(
  message: string,
  ...actions: string[]
): Thenable<string | undefined> {
  return vscode.window.showInformationMessage(message, ...actions);
}

/**
 * Terminal success with nothing to click through to: a green `$(check)` status
 * item for a few seconds; clicking it opens the Flow Output log. Green means
 * "done and succeeded", so never use it for progress, warnings or neutral
 * notices. Use `showSuccessWithActions` when a follow-up action is worth a
 * toast. DESIGN.md § 8.1, ADR 0017.
 */
export function flashSuccess(message: string, command?: string): void {
  publishSuccessFlash(message, command);
}

/**
 * Show a warning toast that offers follow-up actions (e.g. "Open Settings").
 * Resolves to the clicked label, or `undefined` if dismissed.
 */
export function showWarningWithActions(
  message: string,
  ...actions: string[]
): Thenable<string | undefined> {
  return vscode.window.showWarningMessage(message, ...actions);
}

/**
 * Show an error toast built from an unknown thrown value, optionally prefixed
 * (e.g. `showError(err, "Export failed")` → "Export failed: <message>").
 * Folds the near-universal `toErrorMessage(err)` + `showErrorMessage(...)`
 * pairing. Resolves to the clicked action label, or `undefined`.
 */
export function showError(
  error: unknown,
  prefix?: string,
  ...actions: string[]
): Thenable<string | undefined> {
  const detail = toErrorMessage(error);
  const message = prefix ? `${prefix}: ${detail}` : detail;
  return vscode.window.showErrorMessage(message, ...actions);
}

/**
 * Modal yes/no confirmation. Returns `true` only if the user clicked
 * `confirmLabel`; `false` for Cancel / dismissal. Use for any destructive or
 * consequential action — and use it at *every* entry point that triggers the
 * same action, per the Modal Confirmation Parity Rule.
 *
 * @param severity  "warning" (default) uses a warning modal; "info" uses an
 *                  informational modal.
 */
export async function confirmModal(
  message: string,
  confirmLabel: string,
  { severity = "warning" }: { severity?: "info" | "warning" } = {},
): Promise<boolean> {
  const show =
    severity === "warning"
      ? vscode.window.showWarningMessage
      : vscode.window.showInformationMessage;
  const choice = await show(message, { modal: true }, confirmLabel);
  return choice === confirmLabel;
}
