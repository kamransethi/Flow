/**
 * Shared "Flow" output channel for all long-running extension-host
 * operations (git sync, environment setup, library installs, DOCX/PDF
 * export, …). Every line is formatted as:
 *
 *   2026-10-01 11:27:23.629 [info] [Flow][Git] Initial repository scan started
 *
 * so operations from different modules can be told apart in one channel
 * without each module standing up its own `OutputChannel`.
 */

import * as vscode from "vscode";
import { PRODUCT } from "../shared/productIdentity";

export type LogLevel = "info" | "warn" | "error";

const CHANNEL_NAME = PRODUCT.outputChannel;

let channel: vscode.OutputChannel | undefined;

/** Lazily creates (once) and returns the shared output channel. */
export function getOutputChannel(): vscode.OutputChannel {
  if (!channel) {
    channel = vscode.window.createOutputChannel(CHANNEL_NAME);
  }
  return channel;
}

/** Registers the shared channel for disposal on extension deactivation.
 * Call once from `extension.ts` activation. */
export function initializeLogger(context: vscode.ExtensionContext): void {
  context.subscriptions.push(getOutputChannel());
}

function formatTimestamp(date: Date): string {
  const pad = (n: number, len = 2): string => String(n).padStart(len, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`
  );
}

const severityEmitter = new vscode.EventEmitter<LogLevel>();

/**
 * Fires once for every `logWarn`/`logError` call (never `logInfo`) — the
 * one coupling point the status bar indicator (src/features/loggingStatusBar.ts)
 * uses to react to failures without logger.ts knowing the status bar exists.
 */
export function onLogSeverity(
  handler: (level: LogLevel) => void,
): vscode.Disposable {
  return severityEmitter.event(handler);
}

/**
 * Appends one line to the shared output channel as
 * `<timestamp> [level] <scope> <message>`.
 *
 * `scope` is a bracketed module path, e.g. `"[Flow][Git]"`.
 */
export function log(scope: string, level: LogLevel, message: string): void {
  getOutputChannel().appendLine(
    `${formatTimestamp(new Date())} [${level}] ${scope} ${message}`,
  );
}

export function logInfo(scope: string, message: string): void {
  log(scope, "info", message);
}

export function logWarn(scope: string, message: string): void {
  log(scope, "warn", message);
  severityEmitter.fire("warn");
}

/**
 * `opts.toast` defaults to `true`: in addition to the channel line, shows
 * `message` via `showErrorMessage` with a "Show Output" action that reveals
 * the channel. Pass `{ toast: false }` when the caller already shows its
 * own bespoke error toast/action, to avoid a duplicate/conflicting one.
 */
export function logError(
  scope: string,
  message: string,
  opts: { toast?: boolean } = {},
): void {
  log(scope, "error", message);
  severityEmitter.fire("error");
  if (opts.toast === false) return;
  // Wrapped in Promise.resolve() because showErrorMessage's return value
  // isn't guaranteed thenable in every test double that stubs it.
  void Promise.resolve(
    vscode.window.showErrorMessage(message, "Show Output"),
  ).then((choice) => {
    if (choice === "Show Output") {
      getOutputChannel().show(true);
    }
  });
}
