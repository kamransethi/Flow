/**
 * @file statusBarProgress.ts - Shared status-bar progress reporter for
 * multi-step extension-host operations.
 *
 * See harness/docs/DESIGN.md § 8.1 (The feedback decision rule) for the full convention.
 * Long-running operations should go through `startLongRunningOperation`
 * (`longRunningOperation.ts`) so progress, logging and terminal feedback stay
 * together.
 */

import * as vscode from "vscode";

export interface StatusBarProgress {
  /** Same shape as `vscode.Progress` so it can be passed anywhere that expects one. */
  progress: vscode.Progress<{ message?: string; increment?: number }>;
  token: vscode.CancellationToken;
  dispose: () => void;
}

/**
 * Status-bar equivalent of `vscode.window.withProgress`'s notification
 * location. Renders intermediate step messages via a transient
 * `vscode.window.setStatusBarMessage` (spinner icon), replacing the
 * previous message each time `.report({ message })` is called, instead of
 * stacking toast notifications that linger until dismissed.
 *
 * Per the Async Operation Feedback Decision Rule: intermediate steps of a
 * long-running action belong in the status bar; only the terminal outcome
 * (success or error) should be a toast notification — use the shared helpers
 * in `./notifications.ts` (`showSuccessWithActions` / `showError`).
 */
export function createStatusBarProgress(
  initialMessage: string,
): StatusBarProgress {
  const cts = new vscode.CancellationTokenSource();
  let messageHandle = vscode.window.setStatusBarMessage(
    `$(sync~spin) ${initialMessage}`,
  );
  return {
    progress: {
      report: ({ message }) => {
        if (message) {
          messageHandle.dispose();
          messageHandle = vscode.window.setStatusBarMessage(
            `$(sync~spin) ${message}`,
          );
        }
      },
    },
    token: cts.token,
    dispose: () => {
      messageHandle.dispose();
      cts.dispose();
    },
  };
}
