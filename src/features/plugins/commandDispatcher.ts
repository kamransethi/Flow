/**
 * commandDispatcher.ts — resolves which plugin command(s) apply to a given
 * file, disambiguates when more than one plugin claims the same extension
 * (FR-014), and invokes the right runtime (spec 110).
 */

import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import type { ExternalPlugin } from "./registry";
import type { PluginCommand } from "./manifest";
import { ensurePluginPythonEnvironment, runPluginScript } from "./pythonEnv";
import { invokeNodePlugin } from "./nodeRuntime";
import { renderResult } from "./reporting";
import type { PluginResultMessage } from "./protocol";
import {
  startLongRunningOperation,
  type LongRunningOperation,
} from "../../core/longRunningOperation";
import { pluginOperationLog } from "./pluginOutput";
import {
  getExtensionConfig,
  type ExtensionConfig,
} from "../../config/extensionConfig";
import { toErrorMessage } from "../../shared/errorUtils";
import {
  extractEmbeddedMediaToFolder,
  resolveConversionMediaFolder,
} from "./embeddedMedia";

export interface ResolvedCommand {
  plugin: ExternalPlugin;
  command: PluginCommand;
}

/** Every non-palette-only command across every plugin whose whenExtensions
 * includes the given file's extension. */
export function resolveCommandsForFile(
  plugins: ExternalPlugin[],
  filePath: string,
): ResolvedCommand[] {
  const ext = path.extname(filePath).toLowerCase();
  const matches: ResolvedCommand[] = [];
  for (const plugin of plugins) {
    for (const command of plugin.manifest.commands) {
      if (command.paletteOnly) continue;
      if (command.whenExtensions?.map((e) => e.toLowerCase()).includes(ext)) {
        matches.push({ plugin, command });
      }
    }
  }
  return matches;
}

/** Every command across every plugin, for the Command-Palette fallback
 * surface (always available, independent of the active file). */
export function resolveAllCommands(
  plugins: ExternalPlugin[],
): ResolvedCommand[] {
  const all: ResolvedCommand[] = [];
  for (const plugin of plugins) {
    for (const command of plugin.manifest.commands) {
      all.push({ plugin, command });
    }
  }
  return all;
}

async function pickCommand(
  matches: ResolvedCommand[],
): Promise<ResolvedCommand | undefined> {
  if (matches.length === 1) return matches[0];
  const pick = await vscode.window.showQuickPick(
    matches.map((m) => ({
      label: m.command.title,
      description: m.plugin.manifest.displayName,
      match: m,
    })),
    { placeHolder: "Multiple plugins can handle this file — choose one" },
  );
  return pick?.match;
}

/** Finds a non-colliding sibling `.md` output path for `inputPath` —
 * mirrors flow-markitdown's resolveOutputPath collision-avoidance. */
function resolveOutputPath(inputPath: string): string {
  const dir = path.dirname(inputPath);
  const base = path.basename(inputPath, path.extname(inputPath));
  const candidate = path.join(dir, `${base}.md`);
  if (!fs.existsSync(candidate)) return candidate;
  for (let i = 1; i <= 100; i++) {
    const numbered = path.join(dir, `${base}-${i}.md`);
    if (!fs.existsSync(numbered)) return numbered;
  }
  throw new Error(`Could not find an available filename for ${inputPath}`);
}

function substitutePlaceholders(
  args: string[],
  input: string,
  output: string,
): string[] {
  return args.map((a) =>
    a.replace("${input}", input).replace("${output}", output),
  );
}

/** Moves a converted file's base64 images into the configured media folder.
 * A failure warns but never discards the conversion: the file keeps its
 * inline images. */
async function saveEmbeddedMedia(
  outputPath: string,
  config: Pick<ExtensionConfig, "mediaPathBase" | "mediaPath">,
  operation: LongRunningOperation,
): Promise<void> {
  const workspaceFolder =
    vscode.workspace.getWorkspaceFolder(vscode.Uri.file(outputPath))?.uri
      .fsPath ?? null;
  const mediaFolder = resolveConversionMediaFolder(
    outputPath,
    workspaceFolder,
    config.mediaPathBase,
    config.mediaPath,
  );
  try {
    const count = await extractEmbeddedMediaToFolder(outputPath, mediaFolder);
    if (count > 0) operation.log(`Saved ${count} image(s) to ${mediaFolder}`);
  } catch (err) {
    operation.warning(
      `Converted, but the images could not be saved to ${mediaFolder}: ${toErrorMessage(err)}. They stay embedded in the Markdown.`,
    );
  }
}

async function runPythonCommand(
  plugin: ExternalPlugin,
  command: PluginCommand,
  filePath: string | undefined,
  operation: LongRunningOperation,
): Promise<{ outputPath?: string; result?: PluginResultMessage }> {
  const { projectDir } = await ensurePluginPythonEnvironment({
    pluginId: plugin.manifest.id,
    manifestDir: plugin.manifestDir,
    copyToRuntimeDir: plugin.source === "bundled",
    pythonVersion: plugin.manifest.pythonVersion!,
    requirementsRelPath: plugin.manifest.requirements!,
    onProgress: (p) => {
      operation.report(p.detail);
    },
    onLog: operation.log,
  });

  operation.report(`${plugin.manifest.displayName}: running...`);

  const outputPath = filePath ? resolveOutputPath(filePath) : undefined;
  const config = getExtensionConfig();
  const extractMedia = config.conversionExtractEmbeddedMedia;
  const args = substitutePlaceholders(
    [
      ...(command.args ?? []),
      ...(extractMedia ? (command.embeddedMediaArgs ?? []) : []),
    ],
    filePath ?? "",
    outputPath ?? "",
  );
  const scriptPath = path.join(projectDir, plugin.manifest.entry);
  operation.log(`$ python -u ${scriptPath} ${args.join(" ")}`);
  // Progress messages (spec 111) stream into the same status bar; the
  // terminal `result` message is returned for the caller to render.
  const { result, stderr } = await runPluginScript(
    projectDir,
    scriptPath,
    args,
    {
      onMessage: (message) => {
        if (message.type === "progress") {
          operation.report(message.message);
        }
      },
    },
  );
  if (stderr) operation.log(stderr);
  if (extractMedia && outputPath?.toLowerCase().endsWith(".md")) {
    operation.report(`${plugin.manifest.displayName}: saving images...`);
    await saveEmbeddedMedia(outputPath, config, operation);
  }
  return { outputPath, result };
}

/** Resolves `command.chainsTo` to the command whose args actually run — a
 * chaining command (e.g. "Open as Markdown") need not duplicate the target
 * command's args (data-model.md § PluginCommand.chainsTo). */
function resolveEffectiveCommand(
  plugin: ExternalPlugin,
  command: PluginCommand,
): PluginCommand {
  if (!command.chainsTo) return command;
  const target = plugin.manifest.commands.find(
    (c) => c.id === command.chainsTo,
  );
  return target ?? command;
}

async function runResolvedCommand(
  resolved: ResolvedCommand,
  filePath: string | undefined,
): Promise<void> {
  const { plugin, command } = resolved;
  const operation = startLongRunningOperation({
    title: `${plugin.manifest.displayName}: ${command.title}`,
    statusMessage: `${plugin.manifest.displayName}: setting up...`,
    log: pluginOperationLog,
  });
  try {
    let outputPath: string | undefined;
    let result: PluginResultMessage | undefined;

    if (plugin.manifest.runtime === "python") {
      const effectiveCommand = resolveEffectiveCommand(plugin, command);
      const out = await runPythonCommand(
        plugin,
        effectiveCommand,
        filePath,
        operation,
      );
      outputPath = out.outputPath;
      result = out.result;
    } else {
      // Node plugins report progress/results in-process via the context
      // (spec 111); invokeNodePlugin returns the terminal result, if any.
      result = await invokeNodePlugin(
        plugin,
        command.id,
        filePath,
        (message) => {
          if (message.type === "progress") {
            operation.report(message.message);
          }
        },
        (error) => operation.failure(error, plugin.manifest.displayName),
      );
    }

    if (command.chainsTo && outputPath) {
      // A chaining command (e.g. "Open as Markdown") immediately opens the
      // produced file, so we don't also pop the result's action toast — that
      // would offer an "Open" button for a file we just opened. A quiet
      // status-bar confirmation is enough.
      const doc = await vscode.workspace.openTextDocument(outputPath);
      await vscode.window.showTextDocument(doc);
      operation.flash(
        `${plugin.manifest.displayName}: ${path.basename(outputPath)}`,
      );
    } else if (result) {
      // The plugin described its own outcome (spec 111) — render it, letting
      // the host pick the surface per harness/docs/DESIGN.md § 8.
      operation.log(
        `${result.status}: ${result.message ?? plugin.manifest.displayName}`,
      );
      renderResult(result, plugin.manifest.displayName);
    } else if (outputPath) {
      // Protocol-less fallback (spec 110 behavior): a plain script that just
      // produced an output file.
      void operation.success(
        `${plugin.manifest.displayName}: created ${path.basename(outputPath)}`,
      );
    }
  } catch (err) {
    operation.failure(
      err,
      `${plugin.manifest.displayName} — ${command.title} failed`,
    );
  } finally {
    operation.dispose();
  }
}

/** Handler for the Explorer context-menu generic command. */
export async function runFileCommand(
  plugins: ExternalPlugin[],
  uri?: vscode.Uri,
  selectedUris?: vscode.Uri[],
): Promise<void> {
  const targets =
    selectedUris && selectedUris.length > 0 ? selectedUris : uri ? [uri] : [];
  for (const target of targets) {
    const matches = resolveCommandsForFile(plugins, target.fsPath);
    if (matches.length === 0) continue;
    const chosen = await pickCommand(matches);
    if (chosen) await runResolvedCommand(chosen, target.fsPath);
  }
}

/**
 * Runs one specific, already-known plugin+command pair directly (no
 * disambiguation quick-pick) — used by the convenience commands
 * package.json declares for first-party bundled plugins (e.g. "Convert to
 * Markdown"), so they keep a real, specific menu label instead of the
 * generic "Run Plugin Command" fallback that external/ambiguous cases use.
 * Falls back to an informational message if the named plugin/command is no
 * longer present (e.g. the bundled plugin failed to load).
 */
export async function runNamedPluginCommand(
  plugins: ExternalPlugin[],
  pluginId: string,
  commandId: string,
  uri?: vscode.Uri,
  selectedUris?: vscode.Uri[],
): Promise<void> {
  const plugin = plugins.find((p) => p.manifest.id === pluginId);
  const command = plugin?.manifest.commands.find((c) => c.id === commandId);
  if (!plugin || !command) {
    void vscode.window.showInformationMessage(
      `The "${pluginId}" plugin isn't available. Try "Run Plugin Command..." instead.`,
    );
    return;
  }
  const targets =
    selectedUris && selectedUris.length > 0 ? selectedUris : uri ? [uri] : [];
  for (const target of targets) {
    await runResolvedCommand({ plugin, command }, target.fsPath);
  }
}

/** Handler for the Command-Palette generic fallback command. */
export async function runPaletteCommand(
  plugins: ExternalPlugin[],
): Promise<void> {
  const activeFile = vscode.window.activeTextEditor?.document.uri.fsPath;
  const candidates = activeFile
    ? resolveCommandsForFile(plugins, activeFile)
    : [];
  const matches =
    candidates.length > 0 ? candidates : resolveAllCommands(plugins);
  if (matches.length === 0) {
    void vscode.window.showInformationMessage("No plugins are installed.");
    return;
  }
  const chosen = await pickCommand(matches);
  if (chosen) await runResolvedCommand(chosen, activeFile);
}
