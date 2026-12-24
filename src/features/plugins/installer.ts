/**
 * installer.ts — batch "install/update all plugins" and orphaned-environment
 * pruning (spec 110, FR-009/FR-010/FR-017).
 */

import * as fs from "fs";
import * as path from "path";
import type { ExternalPlugin } from "./registry";
import {
  ensurePluginPythonEnvironment,
  getPluginsRuntimeDir,
} from "./pythonEnv";

export interface PluginInstallSummary {
  id: string;
  displayName: string;
  success: boolean;
  error?: string;
}

/**
 * Installs/updates every discovered plugin's dependencies one at a time.
 * A single plugin's failure is caught and recorded — it never stops the
 * rest of the batch from being attempted (FR-010).
 */
export async function installAllPlugins(
  plugins: ExternalPlugin[],
  onPluginProgress?: (detail: string) => void,
  onLog?: (line: string) => void,
): Promise<PluginInstallSummary[]> {
  const summaries: PluginInstallSummary[] = [];
  for (const plugin of plugins) {
    if (plugin.manifest.runtime !== "python") {
      // Node plugins run in-process with no separate dependency install step.
      summaries.push({
        id: plugin.manifest.id,
        displayName: plugin.manifest.displayName,
        success: true,
      });
      continue;
    }
    onPluginProgress?.(`Installing ${plugin.manifest.displayName}...`);
    try {
      await ensurePluginPythonEnvironment({
        pluginId: plugin.manifest.id,
        manifestDir: plugin.manifestDir,
        copyToRuntimeDir: plugin.source === "bundled",
        pythonVersion: plugin.manifest.pythonVersion!,
        requirementsRelPath: plugin.manifest.requirements!,
        onProgress: (p) =>
          onPluginProgress?.(`${plugin.manifest.displayName}: ${p.detail}`),
        onLog,
      });
      summaries.push({
        id: plugin.manifest.id,
        displayName: plugin.manifest.displayName,
        success: true,
      });
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      summaries.push({
        id: plugin.manifest.id,
        displayName: plugin.manifest.displayName,
        success: false,
        error,
      });
    }
  }
  return summaries;
}

/**
 * Removes provisioned environments under the plugins-runtime directory that
 * no longer correspond to any currently-discovered plugin id (FR-017/SC-007).
 * Returns the ids of pruned directories.
 */
export function pruneOrphanedEnvironments(plugins: ExternalPlugin[]): string[] {
  const runtimeDir = getPluginsRuntimeDir();
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(runtimeDir, { withFileTypes: true });
  } catch {
    return [];
  }
  const currentIds = new Set(plugins.map((p) => p.manifest.id));
  const pruned: string[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || currentIds.has(entry.name)) continue;
    fs.rmSync(path.join(runtimeDir, entry.name), {
      recursive: true,
      force: true,
    });
    pruned.push(entry.name);
  }
  return pruned;
}
