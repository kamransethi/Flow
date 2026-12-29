/**
 * CLI and MCP commands (spec 216): install/repair the `flow` CLI on PATH and
 * connect external agents to `flow mcp` with explicit consent.
 */

import * as vscode from "vscode";
import type { FeatureActivator } from "../core/featureActivator";
import { logInfo, logWarn } from "../core/logger";
import {
  inspectCli,
  installCli,
  type CliInstallResult,
} from "../services/cliInstall";
import {
  MCP_CLIENTS,
  mcpClientConfigPath,
  upsertMcpClientConfig,
  type McpClientId,
} from "../services/mcpClientConfig";
import { registerDoctorCheck } from "../services/doctorChecks";
import {
  confirmModal,
  flashSuccess,
  showError,
  showSuccessWithActions,
} from "./notifications";

export const INSTALL_CLI_COMMAND = "flow.installCli";
export const CONNECT_MCP_COMMAND = "flow.connectMcp";
export const MCP_PROVIDER_ID = "flow.mcp";

const LOG_SCOPE = "[Flow][CLI]";

function extensionVersion(context: vscode.ExtensionContext): string {
  const pkg = context.extension?.packageJSON as
    { version?: unknown } | undefined;
  return typeof pkg?.version === "string" && pkg.version
    ? pkg.version
    : "0.0.0";
}

function installFor(
  context: vscode.ExtensionContext,
): Promise<CliInstallResult> {
  return installCli({
    extensionPath: context.extensionUri.fsPath,
    version: extensionVersion(context),
    editorPath: process.execPath,
  });
}

/** Install or repair the CLI and report the result (Command Palette). */
async function runInstallCommand(
  context: vscode.ExtensionContext,
): Promise<void> {
  try {
    const result = await installFor(context);
    logInfo(
      LOG_SCOPE,
      `Installed CLI at ${result.cliPath} (${result.shimPath}).`,
    );
    const pathNote =
      result.path.note ??
      (result.path.changed
        ? "Added the Flow bin folder to your PATH."
        : "The Flow bin folder is already on PATH.");
    flashSuccess(
      `Flow CLI ready: ${result.shimPath}. ${pathNote} Open a new terminal and run flow help.`,
    );
  } catch (err) {
    await showError(err, "Could not install the Flow CLI");
  }
}

async function runConnectMcpCommand(
  context: vscode.ExtensionContext,
): Promise<void> {
  try {
    const picks = await vscode.window.showQuickPick(
      MCP_CLIENTS.map((client) => ({
        label: client.label,
        description: mcpClientConfigPath(client.id),
        clientId: client.id,
      })),
      {
        canPickMany: true,
        title: "Connect agents to Flow MCP",
        placeHolder: "Choose the agents whose MCP config should get Flow",
      },
    );
    if (!picks || picks.length === 0) return;
    const ids = picks.map((p) => p.clientId as McpClientId);
    const paths = ids.map((id) => `- ${mcpClientConfigPath(id)}`).join("\n");
    const confirmed = await confirmModal(
      `Add Flow's MCP server to ${ids.length} agent config(s)? Only Flow's own entry is changed:\n${paths}`,
      "Connect",
      { severity: "info" },
    );
    if (!confirmed) return;
    const installed = await installFor(context);
    const input = { runtime: process.execPath, cliPath: installed.cliPath };
    const failed: string[] = [];
    let changedCount = 0;
    for (const id of ids) {
      try {
        const result = upsertMcpClientConfig(id, input);
        if (result.changed) changedCount++;
      } catch (err) {
        failed.push(
          `${id}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    if (failed.length > 0) {
      await showError(
        new Error(failed.join("; ")),
        "Some MCP configs could not be updated",
      );
    }
    if (changedCount > 0 || failed.length === 0) {
      showSuccessWithActions(
        changedCount > 0
          ? `Connected Flow MCP in ${changedCount} config(s). Restart the agent to load it.`
          : "Flow MCP was already present in the selected config(s).",
      );
    }
  } catch (err) {
    await showError(err, "Could not connect agents to Flow MCP");
  }
}

type McpProviderApi = {
  registerMcpServerDefinitionProvider?: (
    id: string,
    provider: {
      provideMcpServerDefinitions: () => Promise<unknown[]>;
    },
  ) => vscode.Disposable;
};

type McpStdioCtor = new (
  label: string,
  command: string,
  args?: string[],
  env?: Record<string, string | number | null>,
  version?: string,
) => unknown;

/**
 * Contributes Flow MCP to VS Code's own MCP client (Copilot Chat) when the
 * host supports the 1.101+ API. Returns nothing when the API is unavailable.
 */
function registerMcpProvider(context: vscode.ExtensionContext): void {
  const lmApi = vscode.lm as unknown as McpProviderApi;
  const Stdio = (
    vscode as unknown as { McpStdioServerDefinition?: McpStdioCtor }
  ).McpStdioServerDefinition;
  if (
    typeof lmApi.registerMcpServerDefinitionProvider !== "function" ||
    typeof Stdio !== "function"
  ) {
    return;
  }
  context.subscriptions.push(
    lmApi.registerMcpServerDefinitionProvider(MCP_PROVIDER_ID, {
      provideMcpServerDefinitions: async () => {
        let cliPath: string | undefined;
        try {
          const status = await inspectCli();
          if (status.installed) cliPath = status.cliPath;
          else cliPath = (await installFor(context)).cliPath;
        } catch {
          return [];
        }
        if (!cliPath) return [];
        return [
          new Stdio("Flow", process.execPath, [cliPath, "mcp"], {
            ELECTRON_RUN_AS_NODE: "1",
          }),
        ];
      },
    }),
  );
}

export function registerCliCommands(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand(INSTALL_CLI_COMMAND, () =>
      runInstallCommand(context),
    ),
    vscode.commands.registerCommand(CONNECT_MCP_COMMAND, () =>
      runConnectMcpCommand(context),
    ),
  );
  registerMcpProvider(context);
}

export const cliCommandsActivator: FeatureActivator = {
  id: "cli-commands",
  activate: ({ extensionContext }) => {
    registerCliCommands(extensionContext);
    void installFor(extensionContext)
      .then((result) => {
        logInfo(
          LOG_SCOPE,
          `CLI ${result.changed ? "updated" : "up to date"} at ${result.cliPath}; PATH ${result.path.changed ? "updated" : "unchanged"}.`,
        );
      })
      .catch((err: unknown) => {
        logWarn(
          LOG_SCOPE,
          `Could not install the Flow CLI automatically: ${err instanceof Error ? err.message : String(err)}`,
        );
      });
  },
};

registerDoctorCheck({
  id: "flow-cli",
  label: "Flow CLI",
  description: "The flow command is installed and on PATH for terminal agents.",
  priority: 75,
  run: async () => {
    try {
      const status = await inspectCli();
      if (status.installed && status.onPath) {
        return {
          status: "pass",
          detail: `flow is installed at ${status.shimPath} and on PATH.`,
        };
      }
      if (status.installed) {
        return {
          status: "warn",
          detail: `flow is installed at ${status.shimPath} but its folder is not on PATH.`,
          fixHint:
            "Open a new terminal, or run Flow: Install flow CLI to repair PATH.",
        };
      }
      return {
        status: "warn",
        detail: "The flow CLI is not installed yet.",
        fixHint: "Run Flow: Install flow CLI.",
      };
    } catch (err) {
      return {
        status: "warn",
        detail: `Could not inspect the Flow CLI: ${err instanceof Error ? err.message : String(err)}`,
        fixHint: "Run Flow: Install flow CLI.",
      };
    }
  },
});
