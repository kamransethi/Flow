/**
 * nodeRuntime.ts — in-process invocation of `runtime: "node"` plugins
 * (spec 110, research.md D4). See
 * specs/110-plugin-architecture/contracts/node-plugin-module.md for the
 * module shape this expects, and spec 111 for the reporting additions
 * (reportProgress / reportResult) to the invocation context.
 */

import * as path from "path";
import * as vscode from "vscode";
import type { ExternalPlugin } from "./registry";
import type { PluginProtocolMessage, PluginResultMessage } from "./protocol";

export interface NodePluginInvocationContext {
  filePath?: string;
  showInformationMessage(message: string): void;
  showErrorMessage(message: string): void;
  /** Report an ongoing status update (spec 111) — rendered in the status bar. */
  reportProgress(message: string, increment?: number): void;
  /** Report the terminal outcome (spec 111) — rendered by the host. */
  reportResult(result: PluginResultMessage): void;
}

export interface NodePluginModule {
  invoke(
    commandId: string,
    context: NodePluginInvocationContext,
  ): Promise<void>;
}

function buildContext(
  filePath: string | undefined,
  onMessage: ((message: PluginProtocolMessage) => void) | undefined,
  captureResult: (result: PluginResultMessage) => void,
): NodePluginInvocationContext {
  return {
    filePath,
    showInformationMessage: (message) => {
      void vscode.window.showInformationMessage(message);
    },
    showErrorMessage: (message) => {
      void vscode.window.showErrorMessage(message);
    },
    reportProgress: (message, increment) => {
      onMessage?.({ type: "progress", message, increment });
    },
    reportResult: (result) => {
      captureResult(result);
      onMessage?.(result);
    },
  };
}

/**
 * Loads and invokes a Node-runtime plugin's command, always inside a
 * try/catch — a plugin throwing or rejecting is contained to a scoped error
 * message and never propagates out of the dispatcher (FR-018). Returns the
 * terminal result the plugin reported via `ctx.reportResult`, if any.
 */
export async function invokeNodePlugin(
  plugin: ExternalPlugin,
  commandId: string,
  filePath?: string,
  onMessage?: (message: PluginProtocolMessage) => void,
  onError?: (error: Error, message: string) => void,
): Promise<PluginResultMessage | undefined> {
  let result: PluginResultMessage | undefined;
  try {
    const entryPath = path.join(plugin.manifestDir, plugin.manifest.entry);

    // Dynamic require by design: the plugin's entry path is only known at
    // runtime (discovered from plugin.json) — that's exactly the "import
    // via configuration, no code change" contract this feature exists for.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require(entryPath) as NodePluginModule;
    if (typeof mod?.invoke !== "function") {
      throw new Error(
        `plugin "${plugin.manifest.id}"'s entry module does not export an invoke() function`,
      );
    }
    await mod.invoke(
      commandId,
      buildContext(filePath, onMessage, (r) => (result = r)),
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (onError) {
      onError(err instanceof Error ? err : new Error(message), message);
    } else {
      void vscode.window.showErrorMessage(
        `${plugin.manifest.displayName}: ${message}`,
      );
    }
  }
  return result;
}
