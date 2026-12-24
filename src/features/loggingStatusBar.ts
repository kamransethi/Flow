/**
 * loggingStatusBar.ts — tracks the worst unacknowledged severity logged via
 * logWarn/logError (src/core/logger.ts) since the user last opened the log.
 * The Updates status bar item (`flow.status.updates`, features/flowStatusBar.ts)
 * shows it with a warning/error background; its click (this module's command)
 * reveals the shared "Flow" output channel and clears the indicator.
 */

import * as vscode from "vscode";
import { onLogSeverity, getOutputChannel, type LogLevel } from "../core/logger";
import {
  updateFlowStatus,
  type LogSeverity,
} from "../services/flowStatusState";

/** Pure: the severity after `incoming` is logged. Exported for unit tests. */
export function raiseLogSeverity(
  current: LogSeverity,
  incoming: LogLevel,
): LogSeverity {
  if (incoming === "error") return "error";
  if (incoming === "warn" && current !== "error") return "warn";
  return current;
}

const COMMAND_ID = "flow.logging.statusBarClick";

/** Tracks logged severity and registers the "open log and clear" command. */
export function registerLoggingStatusBar(
  context: vscode.ExtensionContext,
): void {
  let severity: LogSeverity = "none";
  const publish = (): void => {
    updateFlowStatus("updates", { logSeverity: severity });
  };

  const sub = onLogSeverity((level) => {
    const next = raiseLogSeverity(severity, level);
    if (next === severity) return;
    severity = next;
    publish();
  });

  const clickCommand = vscode.commands.registerCommand(COMMAND_ID, () => {
    severity = "none";
    publish();
    getOutputChannel().show(true);
  });

  publish();
  context.subscriptions.push(sub, clickCommand);
}
