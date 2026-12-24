/**
 * index.ts — plugin system activation entry point (spec 110).
 *
 * Discovers plugins at startup (and again on `rediscoverPlugins`, which the
 * Plugins view's Refresh calls), sets the `when`-clause context array that
 * gates the static Explorer menu entry, and registers the small set of
 * generic commands declared in package.json. See
 * specs/110-plugin-architecture/plan.md for the overall design.
 */

import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import {
  discoverPlugins,
  computeContextMenuExtensions,
  type ExternalPlugin,
  type PluginDiscoveryDiagnostic,
} from "./registry";
import {
  runFileCommand,
  runPaletteCommand,
  runNamedPluginCommand,
} from "./commandDispatcher";
import { installAllPlugins, pruneOrphanedEnvironments } from "./installer";
import { readPluginInstallState } from "./pythonEnv";
import { startLongRunningOperation } from "../../core/longRunningOperation";
import {
  disposePluginOutputChannel,
  OPEN_OUTPUT_ACTION,
  pluginOperationLog,
} from "./pluginOutput";
import { logWarn } from "../../core/logger";
import { getFlowHomeDir } from "../../core/graph/storagePaths";
import {
  registerDoctorCheck,
  type DoctorCheckResult,
} from "../../services/doctorChecks";
import { FLOW_HOME_VIEW_ID } from "../home/homeTree";
import { PRODUCT } from "../../shared/productIdentity";

const CONTEXT_MENU_EXTENSIONS_KEY = "flow.plugins.contextMenuExtensions";

let rescan: (() => void) | undefined;
let installing = false;
const changeListeners = new Set<() => void>();

function notifyPluginsChanged(): void {
  for (const listener of changeListeners) listener();
}

/** Re-scans the bundled and external plugin folders (no-op before activation). */
export function rediscoverPlugins(): void {
  rescan?.();
  notifyPluginsChanged();
}

/** True while "Install all plugins" runs. */
export function isInstallingPlugins(): boolean {
  return installing;
}

/** Fires after a re-scan and when an install starts or ends. */
export function onPluginsChanged(listener: () => void): vscode.Disposable {
  changeListeners.add(listener);
  return { dispose: () => changeListeners.delete(listener) };
}

export function getBundledPluginsDir(extensionPath: string): string {
  return path.join(extensionPath, "dist", "plugins");
}

export function getExternalPluginsDir(): string {
  return path.join(getFlowHomeDir(), "plugins");
}

function logDiagnostics(diagnostics: PluginDiscoveryDiagnostic[]): void {
  for (const d of diagnostics) {
    logWarn("[Plugins]", `Skipped ${d.dir}: ${d.reason}`);
  }
}

export async function checkMarkitdownPlugin(
  extensionPath: string,
): Promise<DoctorCheckResult> {
  const { plugins } = discoverPlugins(
    getBundledPluginsDir(extensionPath),
    getExternalPluginsDir(),
  );
  const markitdown = plugins.find((p) => p.manifest.id === "markitdown");
  if (!markitdown) {
    return {
      status: "fail",
      detail: "markitdown plugin not discovered",
      fixHint:
        "Reinstall the extension — the bundled markitdown plugin is missing from dist/plugins.",
    };
  }
  if (!readPluginInstallState(markitdown.projectDir)) {
    return {
      status: "warn",
      detail: "markitdown plugin discovered but not installed",
      fixHint: `Run '${PRODUCT.commandCategory}: Install all plugins' from the Command Palette.`,
    };
  }
  return { status: "pass", detail: "markitdown plugin installed" };
}

export function activatePlugins(
  context: vscode.ExtensionContext,
): vscode.Disposable[] {
  registerDoctorCheck({
    id: "markitdown-plugin",
    label: "markitdown plugin",
    description:
      "Converts Office/PDF files to Markdown from the Explorer context menu",
    priority: 6,
    run: () => checkMarkitdownPlugin(context.extensionPath),
  });
  let plugins: ExternalPlugin[] = [];

  function refresh(): void {
    const { plugins: discovered, diagnostics } = discoverPlugins(
      getBundledPluginsDir(context.extensionPath),
      getExternalPluginsDir(),
    );
    plugins = discovered;
    logDiagnostics(diagnostics);
    void vscode.commands.executeCommand(
      "setContext",
      CONTEXT_MENU_EXTENSIONS_KEY,
      computeContextMenuExtensions(plugins),
    );
  }

  refresh();
  rescan = refresh;

  const disposables: vscode.Disposable[] = [
    vscode.commands.registerCommand(
      "flow.plugins.runFileCommand",
      (uri?: vscode.Uri, selectedUris?: vscode.Uri[]) =>
        runFileCommand(plugins, uri, selectedUris),
    ),
    vscode.commands.registerCommand("flow.plugins.runCommand", () =>
      runPaletteCommand(plugins),
    ),
    // Convenience commands for the first-party bundled markitdown plugin
    // (spec 110 US1) — keep a real, specific menu label ("Convert to
    // Markdown") instead of the generic dispatcher's fallback label.
    // External/community plugins rely on runFileCommand/runCommand above.
    vscode.commands.registerCommand(
      "flow.markitdown.convertToMarkdown",
      (uri?: vscode.Uri, selectedUris?: vscode.Uri[]) =>
        runNamedPluginCommand(
          plugins,
          "markitdown",
          "convertFile",
          uri,
          selectedUris,
        ),
    ),
    vscode.commands.registerCommand(
      "flow.markitdown.openAsMarkdown",
      (uri?: vscode.Uri, selectedUris?: vscode.Uri[]) =>
        runNamedPluginCommand(
          plugins,
          "markitdown",
          "openAsMarkdown",
          uri,
          selectedUris,
        ),
    ),
    // External plugins live in the Flow home, a hidden folder on macOS and
    // Windows (spec 165), so users need a way to find it.
    vscode.commands.registerCommand("flow.plugins.openFolder", async () => {
      const dir = getExternalPluginsDir();
      fs.mkdirSync(dir, { recursive: true });
      await vscode.commands.executeCommand(
        "revealFileInOS",
        vscode.Uri.file(dir),
      );
    }),
    vscode.commands.registerCommand(
      "flow.plugins.installAllPlugins",
      async () => {
        if (plugins.length === 0) {
          void vscode.window.showInformationMessage(
            "No plugins are installed — nothing to do.",
          );
          return;
        }
        const operation = startLongRunningOperation({
          title: "Install All Plugins",
          statusMessage: "Installing plugins...",
          log: pluginOperationLog,
        });
        installing = true;
        notifyPluginsChanged();
        try {
          // Progress also shows on Flow Home, whose Setup tab runs this.
          await vscode.window.withProgress(
            {
              location: { viewId: FLOW_HOME_VIEW_ID },
              title: "Installing plugins",
            },
            () => installAndReport(),
          );
        } finally {
          installing = false;
          notifyPluginsChanged();
          operation.dispose();
        }

        async function installAndReport(): Promise<void> {
          pruneOrphanedEnvironments(plugins);
          const summaries = await installAllPlugins(
            plugins,
            (detail) => {
              operation.report(detail);
            },
            operation.log,
          );
          const failed = summaries.filter((s) => !s.success);
          if (failed.length === 0) {
            void operation.success(
              `Installed/updated ${summaries.length} plugin(s) successfully.`,
            );
          } else {
            const detail = failed
              .map((f) => `- ${f.displayName}: ${f.error}`)
              .join("\n");
            logWarn("[Plugins]", `Install failures:\n${detail}`);
            operation.log(`✗ Install failures:\n${detail}`);
            operation.warning(
              `${summaries.length - failed.length}/${summaries.length} plugins installed, ${failed.length} failed.`,
              OPEN_OUTPUT_ACTION,
            );
          }
        }
      },
    ),
    { dispose: disposePluginOutputChannel },
    {
      dispose: () => {
        rescan = undefined;
      },
    },
  ];

  context.subscriptions.push(...disposables);
  return disposables;
}
