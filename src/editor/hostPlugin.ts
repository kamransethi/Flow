/**
 * HostPlugin — interface for self-registering handler modules.
 *
 * Each handler file exports a `plugin: HostPlugin` object.
 * MarkdownEditorProvider imports the ALL_HANDLER_PLUGINS barrel and
 * registers all handlers in a single loop — it no longer needs to
 * know about individual handler files.
 */

import type { MessageRouter } from "./messageRouter";
import type { DocumentSync } from "./handlers/documentSyncHandler";
import type * as vscode from "vscode";
import type { UpdateChecker } from "../services/updateChecker";

/** Context available to all host plugins at registration time. */
export interface HostPluginContext {
  extensionContext: vscode.ExtensionContext;
  sync: DocumentSync;
  getWebviewSettings: () => object;
  /** Injected from extension.ts — plugins must not import extension.ts. */
  getUpdateChecker: () => UpdateChecker | undefined;
}

/** A self-contained handler plugin that registers its message types on the router. */
export interface HostPlugin {
  /** Called once per MarkdownEditorProvider construction. */
  register(router: MessageRouter, ctx: HostPluginContext): void;
}
