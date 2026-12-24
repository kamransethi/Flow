/**
 * Headless vault engine options (ADR 0022): the editor and CLI adapters inject
 * the little that differs (settings, logging, cache root) while every parser,
 * store, query and write operation stays shared and vscode-free.
 */

import { DEFAULT_LINK_GUARDIAN_IGNORE } from "./vaultConfig";

export interface VaultEngineConfig {
  fullTextSearch: boolean;
  linkGuardianIgnore: string;
}

export const DEFAULT_VAULT_ENGINE_CONFIG: VaultEngineConfig = {
  fullTextSearch: false,
  linkGuardianIgnore: DEFAULT_LINK_GUARDIAN_IGNORE,
};

export type VaultEngineLogLevel = "info" | "warn" | "error";

/** Host forwards to core/logger; CLI writes warnings/errors to stderr. */
export type VaultEngineLog = (
  level: VaultEngineLogLevel,
  scope: string,
  message: string,
) => void;

export interface VaultEngineOptions {
  /** Re-read on each use so live settings changes apply like the editor did. */
  getConfig?: () => VaultEngineConfig;
  log?: VaultEngineLog;
  /** Leave undefined for the shared editor storage (Flow home). */
  storageRoot?: string;
}

export function readVaultEngineConfig(
  options: VaultEngineOptions = {},
): VaultEngineConfig {
  return options.getConfig?.() ?? DEFAULT_VAULT_ENGINE_CONFIG;
}

export function writeVaultEngineLog(
  options: VaultEngineOptions,
  level: VaultEngineLogLevel,
  message: string,
): void {
  options.log?.(level, "[Flow][Graph]", message);
}
