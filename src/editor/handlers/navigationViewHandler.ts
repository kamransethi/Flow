/**
 * Author: Flux Software
 *
 * Navigation and view handlers for the markdown editor.
 * Extracted from MarkdownEditorProvider for modularity.
 */

import * as vscode from "vscode";
import { MessageType } from "../../shared/messageTypes";
import { type HandlerContext, type MessageRouter } from "../messageRouter";
import {
  getIndexerCallbacks,
  getGraphCallbacks,
} from "../../features/flow/index";
import { openSettingsPanel } from "../SettingsPanel";
import { normalizeSettingsTarget } from "../../shared/settingsPages";

/** Register all navigation/view message handlers with the router. */
export function registerNavigationViewHandlers(
  router: MessageRouter,
  context: vscode.ExtensionContext,
): void {
  router.register(MessageType.OPEN_SOURCE_VIEW, handleOpenSourceView);
  router.register(MessageType.OPEN_IN_TEXT_EDITOR, handleOpenInTextEditor);
  router.register(MessageType.OPEN_EXTENSION_SETTINGS, (message, ctx) =>
    handleOpenExtensionSettings(message, ctx, context),
  );
}

function handleOpenSourceView(
  _message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): void {
  // Open the source file in a split view with VS Code's default text editor
  vscode.commands.executeCommand(
    "vscode.openWith",
    ctx.document.uri,
    "default",
    vscode.ViewColumn.Beside,
  );
}

function handleOpenInTextEditor(
  _message: { type: string; [key: string]: unknown },
  ctx: HandlerContext,
): void {
  // Replace the current custom editor tab with the native text editor
  vscode.commands.executeCommand(
    "vscode.openWith",
    ctx.document.uri,
    "default",
    vscode.ViewColumn.Active,
  );
}

function handleOpenExtensionSettings(
  message: { type: string; [key: string]: unknown },
  _ctx: HandlerContext,
  context: vscode.ExtensionContext,
): void {
  const indexerCbs = getIndexerCallbacks();
  const graphCbs = getGraphCallbacks();
  openSettingsPanel(context, {
    ...normalizeSettingsTarget(message),
    ...(indexerCbs ? { indexer: indexerCbs } : {}),
    ...(graphCbs ? { graph: graphCbs } : {}),
  });
}

// HostPlugin manifest — delegates to the existing register function above.
import type { HostPlugin } from "../hostPlugin";
export const plugin: HostPlugin = {
  register(router, ctx) {
    registerNavigationViewHandlers(router, ctx.extensionContext);
  },
};
