import type { SettingDef } from "../../../webview/settings/settingsPageDefs";

/** Per-row result of the last write, driven by SETTINGS_UPDATE_RESULT. */
export type SettingStatus =
  { state: "saved" } | { state: "error"; message: string };

export type SettingStatusMap = Record<string, SettingStatus>;

/** How long the "Saved" tick stays visible. */
export const SAVED_TICK_MS = 2000;

const KEY_PREFIX = "flow.";

/** Rows are keyed by the bare registry key, whichever form the sender used. */
export function normalizeSettingKey(key: string): string {
  return key.startsWith(KEY_PREFIX) ? key.slice(KEY_PREFIX.length) : key;
}

export function applyUpdateResult(
  prev: SettingStatusMap,
  result: { key: string; ok: boolean; error?: string },
): SettingStatusMap {
  return {
    ...prev,
    [normalizeSettingKey(result.key)]: result.ok
      ? { state: "saved" }
      : {
          state: "error",
          message: result.error || "Could not save this setting.",
        },
  };
}

export function clearSettingStatus(
  prev: SettingStatusMap,
  key: string,
): SettingStatusMap {
  const normalized = normalizeSettingKey(key);
  if (!(normalized in prev)) return prev;
  const next = { ...prev };
  delete next[normalized];
  return next;
}

export type NumberParseResult =
  { ok: true; value: number } | { ok: false; message: string };

/**
 * Validate the raw text of a number field. An emptied field parses to NaN,
 * which would otherwise be written to the user's settings.json as null.
 */
export function parseNumberInput(
  raw: string,
  def: Pick<SettingDef, "min" | "max">,
): NumberParseResult {
  const trimmed = raw.trim();
  const value = trimmed === "" ? NaN : Number(trimmed);
  if (!Number.isFinite(value)) {
    return {
      ok: false,
      message: "Enter a number. The previous value is kept.",
    };
  }
  if (def.min !== undefined && value < def.min) {
    return {
      ok: false,
      message: `Must be at least ${def.min}. The previous value is kept.`,
    };
  }
  if (def.max !== undefined && value > def.max) {
    return {
      ok: false,
      message: `Must be at most ${def.max}. The previous value is kept.`,
    };
  }
  return { ok: true, value };
}

const NOT_RESETTABLE = new Set<SettingDef["type"]>([
  "readonly",
  "action",
  "secret",
]);

/**
 * True when the user has set a value that differs from the registry default,
 * so the row can offer "reset". An unset value (undefined) is the default.
 */
export function differsFromDefault(
  value: unknown,
  def: Pick<SettingDef, "type" | "default">,
): boolean {
  if (NOT_RESETTABLE.has(def.type) || def.default === undefined) return false;
  if (value === undefined) return false;
  return JSON.stringify(value) !== JSON.stringify(def.default);
}
