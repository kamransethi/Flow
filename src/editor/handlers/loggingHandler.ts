/**
 * Author: Flux Software
 *
 * Logging/notification handlers for the markdown editor.
 * Extracted from MarkdownEditorProvider for modularity.
 *
 * Three sanctioned webview -> host notification patterns are relayed here:
 *   SHOW_ERROR  -> durable VS Code error notification (dismiss-until-acknowledged)
 *   SHOW_INFO   -> VS Code information notification (used where the webview
 *                  itself decides durable visibility is warranted)
 *   SHOW_STATUS -> transient status bar message (no decision, no input)
 */

import * as vscode from "vscode";
import { MessageType } from "../../shared/messageTypes";
import { type MessageRouter } from "../messageRouter";
import { logError, logInfo, logWarn } from "../../core/logger";

/** Register all logging/notification message handlers with the router. */
export function registerLoggingHandlers(router: MessageRouter): void {
  router.register(MessageType.SHOW_ERROR, handleShowError);
  router.register(MessageType.SHOW_INFO, handleShowInfo);
  router.register(MessageType.SHOW_STATUS, handleShowStatus);
  router.register(MessageType.WEBVIEW_LOG, handleWebviewLog);
}

function handleShowError(message: {
  type: string;
  [key: string]: unknown;
}): void {
  vscode.window.showErrorMessage(message.message as string);
}

function handleShowInfo(message: {
  type: string;
  [key: string]: unknown;
}): void {
  vscode.window.showInformationMessage(message.message as string);
}

function handleShowStatus(message: {
  type: string;
  [key: string]: unknown;
}): void {
  const durationMs =
    typeof message.durationMs === "number" ? message.durationMs : 3000;
  vscode.window.setStatusBarMessage(message.message as string, durationMs);
}

function handleWebviewLog(message: {
  type: string;
  [key: string]: unknown;
}): void {
  const level = typeof message.level === "string" ? message.level : "info";
  const text =
    typeof message.message === "string"
      ? message.message
      : "Unknown webview log";
  const details = message.details;
  const line =
    details === undefined
      ? text
      : `${text} ${
          typeof details === "string" ? details : JSON.stringify(details)
        }`;
  if (level === "error") {
    logError("[Flow][WEBVIEW]", line, { toast: false });
  } else if (level === "warn") {
    logWarn("[Flow][WEBVIEW]", line);
  } else {
    logInfo("[Flow][WEBVIEW]", line);
  }
}

// HostPlugin manifest — delegates to the existing register function above.
import type { HostPlugin } from "../hostPlugin";
export const plugin: HostPlugin = {
  register(router, _ctx) {
    registerLoggingHandlers(router);
  },
};
