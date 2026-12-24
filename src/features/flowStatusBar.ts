/**
 * flowStatusBar.ts — broadcasts the Flow status state to the shared webview
 * status bar. No native VS Code status bar items are created (ADR 0017):
 * Graph, Writing, Updates and the transient Done flash render inside the
 * shared Flow status bar on every document/panel webview.
 */

import * as vscode from "vscode";
import { getOutputChannel } from "../core/logger";
import { getSuccessFlash, onSuccessFlashChange } from "../core/successFlash";
import { MessageType } from "../shared/messageTypes";
import type { FlowStatusbarSnapshot } from "../shared/flowStatusbar";
import { getFlowStatus, onFlowStatusChange } from "../services/flowStatusState";
import { broadcastToFlowWebviews } from "../services/flowThemeBroadcaster";
import { getExtensionConfig } from "../config/extensionConfig";
import { computeFlowStatusItems, STATUS_COMMANDS } from "./flowStatusModel";

/** Structured snapshot for the shared webview status bar. */
export function buildFlowStatusSnapshot(): FlowStatusbarSnapshot {
  const flash = getSuccessFlash();
  return {
    items: computeFlowStatusItems(getFlowStatus(), {
      homeEnabled: getExtensionConfig().homeEnabled,
    }),
    ...(flash
      ? {
          flash: {
            id: flash.id,
            message: flash.message,
            command: flash.command,
          },
        }
      : {}),
  };
}

/** Broadcast the current snapshot to every open Flow webview. */
export function broadcastFlowStatus(): void {
  broadcastToFlowWebviews({
    type: MessageType.FLOW_STATUS_UPDATE,
    snapshot: buildFlowStatusSnapshot(),
  });
}

/** Keep every open Flow webview's status bar in sync with the shared state. */
export function registerFlowStatusBar(context: vscode.ExtensionContext): void {
  broadcastFlowStatus();
  context.subscriptions.push(
    onFlowStatusChange(() => broadcastFlowStatus()),
    onSuccessFlashChange(() => broadcastFlowStatus()),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("flow.home.enabled")) broadcastFlowStatus();
    }),
    vscode.commands.registerCommand(STATUS_COMMANDS.showLog, () =>
      getOutputChannel().show(true),
    ),
  );
}
