/**
 * registry.ts — discovers plugins from the bundled and external directories
 * and builds the in-memory `ExternalPlugin[]` list (spec 110, FR-001/FR-006).
 *
 * Rebuilt once per activation (research.md D5) — no file watcher, no live
 * reload.
 */

import * as fs from "fs";
import * as path from "path";
import { validateManifest, type PluginManifest } from "./manifest";
import { getPluginsRuntimeDir } from "./pythonEnv";

export type PluginSource = "bundled" | "external";

export interface ExternalPlugin {
  manifest: PluginManifest;
  source: PluginSource;
  /** Directory containing plugin.json — base for resolving entry/requirements. */
  manifestDir: string;
  /** Where `uv` actually runs for python plugins (see data-model.md). */
  projectDir: string;
}

export interface PluginDiscoveryDiagnostic {
  dir: string;
  reason: string;
}

export interface PluginDiscoveryResult {
  plugins: ExternalPlugin[];
  diagnostics: PluginDiscoveryDiagnostic[];
}

function readManifestFile(manifestDir: string): unknown | { error: string } {
  const manifestPath = path.join(manifestDir, "plugin.json");
  let raw: string;
  try {
    raw = fs.readFileSync(manifestPath, "utf8");
  } catch {
    return { error: `no plugin.json found in ${manifestDir}` };
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      error: `plugin.json in ${manifestDir} is not valid JSON: ${message}`,
    };
  }
}

function discoverFromDir(
  dir: string,
  source: PluginSource,
  seenIds: Set<string>,
  diagnostics: PluginDiscoveryDiagnostic[],
): ExternalPlugin[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  const found: ExternalPlugin[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const manifestDir = path.join(dir, entry.name);
    const raw = readManifestFile(manifestDir);
    if (raw && typeof raw === "object" && "error" in raw) {
      diagnostics.push({
        dir: manifestDir,
        reason: (raw as { error: string }).error,
      });
      continue;
    }
    const result = validateManifest(raw);
    if (!result.ok) {
      diagnostics.push({ dir: manifestDir, reason: result.error });
      continue;
    }
    if (seenIds.has(result.manifest.id)) {
      diagnostics.push({
        dir: manifestDir,
        reason: `duplicate plugin id "${result.manifest.id}" — a plugin with this id was already discovered elsewhere; skipping`,
      });
      continue;
    }
    seenIds.add(result.manifest.id);

    const projectDir =
      source === "bundled"
        ? path.join(getPluginsRuntimeDir(), result.manifest.id)
        : manifestDir;

    found.push({ manifest: result.manifest, source, manifestDir, projectDir });
  }
  return found;
}

/** Scans the bundled and external plugin directories and returns every
 * valid, uniquely-identified plugin, plus diagnostics for anything skipped.
 * Never throws — a missing directory or a bad manifest never prevents
 * discovery of the rest (FR-006/FR-015). */
export function discoverPlugins(
  bundledDir: string,
  externalDir: string,
): PluginDiscoveryResult {
  const diagnostics: PluginDiscoveryDiagnostic[] = [];
  const seenIds = new Set<string>();

  // Bundled first, so an external plugin can never silently shadow a
  // first-party one — the external copy is the one skipped as a duplicate.
  const bundled = discoverFromDir(bundledDir, "bundled", seenIds, diagnostics);
  const external = discoverFromDir(
    externalDir,
    "external",
    seenIds,
    diagnostics,
  );

  return { plugins: [...bundled, ...external], diagnostics };
}

/** The de-duplicated, lower-cased set of file extensions across every
 * non-palette-only command in every discovered plugin — set via
 * `setContext` so the static Explorer menu entry can react at runtime
 * (data-model.md § Command Surface derivation). */
export function computeContextMenuExtensions(
  plugins: ExternalPlugin[],
): string[] {
  const extensions = new Set<string>();
  for (const plugin of plugins) {
    for (const command of plugin.manifest.commands) {
      if (command.paletteOnly) continue;
      for (const ext of command.whenExtensions ?? []) {
        extensions.add(ext.toLowerCase());
      }
    }
  }
  return [...extensions].sort();
}
