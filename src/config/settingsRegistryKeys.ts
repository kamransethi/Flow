/**
 * Keys and lookups derived from `SETTINGS_REGISTRY` (kept out of the registry
 * file so it stays within the file-size limit).
 */

import {
  SETTINGS_REGISTRY,
  type SettingRegistryEntry,
} from "./settingsRegistry";

export type SettingsRegistryKey = SettingRegistryEntry["key"];

/** Every registry key, in declaration order. */
export const SETTINGS_REGISTRY_KEYS = SETTINGS_REGISTRY.map(
  (entry) => entry.key,
);

/**
 * The subset of registry keys that the Settings webview panel
 * (`src/editor/SettingsPanel.ts`) is allowed to read/write via
 * `MessageType.UPDATE_SETTING` / `SETTINGS_GET_ALL` — i.e. every
 * `uiVisible` entry.
 */
export const SETTINGS_PANEL_KEYS = SETTINGS_REGISTRY.filter(
  (entry) => entry.uiVisible,
).map((entry) => entry.key);

/** Look up a registry entry by its dotted key. */
export function getSettingRegistryEntry(
  key: string,
): SettingRegistryEntry | undefined {
  return SETTINGS_REGISTRY.find((entry) => entry.key === key);
}
