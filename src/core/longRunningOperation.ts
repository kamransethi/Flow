/**
 * The one host-side route for a user-triggered long-running operation
 * (harness/docs/ABSTRACTIONS.md § Long-running operations): status-bar
 * progress, a header/log line per step in an output channel, and a terminal
 * toast whose failure action opens that log.
 *
 * Background work the user did not trigger publishes to
 * `services/flowStatusState.ts` instead of using a status-bar spinner.
 */

import * as vscode from "vscode";
import { getOutputChannel, logError, logInfo } from "./logger";
import { toErrorMessage } from "../shared/errorUtils";
import {
  flashSuccess,
  showError,
  showSuccessWithActions,
  showWarningWithActions,
} from "./notifications";
import { createStatusBarProgress } from "./statusBarProgress";

export const OPEN_OUTPUT_ACTION = "Open Output";

export interface LongRunningOperationLog {
  /** Start a new run so consecutive runs are easy to tell apart. */
  header(title: string): void;
  /** Append a plain line (phases, command lines, streamed output). */
  line(line: string): void;
  /** Append a failure line; may highlight it as an error. */
  error(line: string): void;
  /** Reveal this log in the Output panel. */
  show(): void;
}

/** Default sink: the shared "Flow" output channel via core/logger. */
export function createSharedOperationLog(
  scope: string,
): LongRunningOperationLog {
  return {
    header: (title) => logInfo(scope, `── ${title} ──────────────────────────`),
    line: (line) => logInfo(scope, line),
    error: (line) => logError(scope, line, { toast: false }),
    show: () => getOutputChannel().show(true),
  };
}

export interface LongRunningOperationOptions {
  /** Short title used as the output header, e.g. `Exported to PDF`. */
  title: string;
  /** Initial status-bar text, e.g. `Exporting to PDF...`. */
  statusMessage: string;
  log?: LongRunningOperationLog;
  /** Logger scope for the default shared sink. */
  scope?: string;
}

export interface LongRunningOperation {
  progress: vscode.Progress<{ message?: string; increment?: number }>;
  token: vscode.CancellationToken;
  log(line: string): void;
  /** Update the status bar; log the same line unless `log: false`. */
  report(message: string, options?: { log?: boolean }): void;
  /** Log success and toast via `showSuccessWithActions` (returns chosen action). */
  success(message: string, ...actions: string[]): Promise<string | undefined>;
  /** Log success and show the transient Flow status-bar check. */
  flash(message: string): void;
  /** Log a partial-failure warning whose action opens the log. */
  warning(message: string, ...actions: string[]): void;
  /** Log failure and toast with **Open Output**; never awaited by callers. */
  failure(error: unknown, prefix?: string, ...actions: string[]): void;
  dispose(): void;
}

export function startLongRunningOperation(
  options: LongRunningOperationOptions,
): LongRunningOperation {
  const log =
    options.log ?? createSharedOperationLog(options.scope ?? "long-running");
  log.header(options.title);
  log.line(options.statusMessage);
  const statusBar = createStatusBarProgress(options.statusMessage);
  let disposed = false;

  const openIfChosen = (choice: string | undefined): void => {
    if (choice === OPEN_OUTPUT_ACTION) log.show();
  };

  return {
    progress: statusBar.progress,
    token: statusBar.token,
    log: (line) => log.line(line),
    report: (message, opts) => {
      statusBar.progress.report({ message });
      if (opts?.log !== false) log.line(message);
    },
    success: (message, ...actions) => {
      log.line(`✓ ${message}`);
      return Promise.resolve(showSuccessWithActions(message, ...actions));
    },
    flash: (message) => {
      log.line(`✓ ${message}`);
      flashSuccess(message);
    },
    warning: (message, ...actions) => {
      log.line(`! ${message}`);
      void Promise.resolve(
        showWarningWithActions(
          message,
          ...uniqueActions(actions, OPEN_OUTPUT_ACTION),
        ),
      ).then(openIfChosen);
    },
    failure: (error, prefix, ...actions) => {
      const detail = toErrorMessage(error);
      const message = prefix ? `${prefix}: ${detail}` : detail;
      log.error(`✗ ${message}`);
      void Promise.resolve(
        showError(error, prefix, ...uniqueActions(actions, OPEN_OUTPUT_ACTION)),
      ).then(openIfChosen);
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      statusBar.dispose();
    },
  };
}

function uniqueActions(actions: string[], required: string): string[] {
  return actions.includes(required) ? actions : [...actions, required];
}
