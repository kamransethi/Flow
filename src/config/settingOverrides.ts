/**
 * Workspace and workspace-folder overrides of `flow.*` settings.
 *
 * The Settings panel writes at User scope, but the effective value (what the
 * panel shows and what the extension reads) can come from a more specific
 * scope. These helpers find such keys so the panel can say so, and remove the
 * override when the user asks.
 */

import * as vscode from "vscode";
import type { SettingOverrideScope } from "../shared/settingsPages";
import {
  clearWorkspaceConfigValue,
  clearWorkspaceFolderConfigValue,
  inspectExtensionConfigValue,
  inspectExtensionConfigValueFor,
} from "./extensionConfig";

/** The subset of `WorkspaceConfiguration.inspect()` read here. */
interface ScopedValues {
  workspaceValue?: unknown;
  workspaceFolderValue?: unknown;
}

/** The most specific explicit scope, or undefined when only User/default apply. */
export function overrideScopeOf(
  atWorkspace: ScopedValues | undefined,
  atFolders: readonly (ScopedValues | undefined)[],
): SettingOverrideScope | undefined {
  if (atFolders.some((v) => v?.workspaceFolderValue !== undefined)) {
    return "workspaceFolder";
  }
  if (atWorkspace?.workspaceValue !== undefined) return "workspace";
  return undefined;
}

/**
 * The value that wins over User scope: the most specific explicit one, so a
 * folder value before a Workspace value. Undefined when there is no override.
 */
export function overrideValueOf(
  atWorkspace: ScopedValues | undefined,
  atFolders: readonly (ScopedValues | undefined)[],
): unknown {
  const folder = atFolders.find((v) => v?.workspaceFolderValue !== undefined);
  return folder ? folder.workspaceFolderValue : atWorkspace?.workspaceValue;
}

function folderUris(): vscode.Uri[] {
  return (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri);
}

/** Scope of the override for every key that has one. */
export function getSettingOverrideScopes(
  keys: readonly string[],
): Record<string, SettingOverrideScope> {
  const folders = folderUris();
  const result: Record<string, SettingOverrideScope> = {};
  for (const key of keys) {
    const scope = overrideScopeOf(
      inspectExtensionConfigValue(key),
      folders.map((uri) => inspectExtensionConfigValueFor(key, uri)),
    );
    if (scope) result[key] = scope;
  }
  return result;
}

/** The overriding value of every key that has an override (S-06, spec 141). */
export function getSettingOverrideValues(
  keys: readonly string[],
): Record<string, unknown> {
  const folders = folderUris();
  const result: Record<string, unknown> = {};
  for (const key of keys) {
    const atWorkspace = inspectExtensionConfigValue(key);
    const atFolders = folders.map((uri) =>
      inspectExtensionConfigValueFor(key, uri),
    );
    if (overrideScopeOf(atWorkspace, atFolders)) {
      result[key] = overrideValueOf(atWorkspace, atFolders);
    }
  }
  return result;
}

/** Removes the Workspace and Workspace-folder values of one key. */
export async function resetSettingOverride(key: string): Promise<void> {
  if (inspectExtensionConfigValue(key)?.workspaceValue !== undefined) {
    await clearWorkspaceConfigValue(key);
  }
  for (const uri of folderUris()) {
    if (
      inspectExtensionConfigValueFor(key, uri)?.workspaceFolderValue !==
      undefined
    ) {
      await clearWorkspaceFolderConfigValue(key, uri);
    }
  }
}
