/**
 * Flow Home persisted-state rules (spec 160), shared by the host store
 * (`services/flowHomeState.ts`). Pure functions that turn untrusted stored
 * values into valid ones.
 */

import { isHomeTab, type HomeTab } from "./payloads/homePayloads";

/** Recently opened notes kept per workspace. */
export const RECENT_NOTES_LIMIT = 8;

export interface HomeGetStartedState {
  dismissed: boolean;
  walkthroughOpened: boolean;
}

function isSafeRelativePath(value: string): boolean {
  if (!value || value.startsWith("/") || value.startsWith("\\")) return false;
  if (/^[a-zA-Z]:/.test(value)) return false;
  return !value.split(/[\\/]/).includes("..");
}

/** Strings that are safe relative paths, unique, at most 8. */
export function sanitizeRecentNotes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || !isSafeRelativePath(item)) continue;
    if (out.includes(item)) continue;
    out.push(item);
    if (out.length === RECENT_NOTES_LIMIT) break;
  }
  return out;
}

/** Moves `rel` to the front. An invalid path leaves the list unchanged. */
export function touchRecent(list: readonly string[], rel: string): string[] {
  if (!isSafeRelativePath(rel)) return [...list];
  return sanitizeRecentNotes([rel, ...list.filter((x) => x !== rel)]);
}

export function sanitizeHomeTab(raw: unknown): HomeTab {
  return isHomeTab(raw) ? raw : "note";
}

/**
 * The remembered Needs attention scope (spec 162): a path inside one of the
 * workspace folders, else undefined ("Whole workspace").
 */
export function sanitizeLinkScope(
  raw: unknown,
  workspaceFolders: readonly string[],
): string | undefined {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 1000) {
    return undefined;
  }
  const inside = workspaceFolders.some((folder) => {
    const base = folder.replace(/[\\/]+$/, "");
    return (
      raw === base || raw.startsWith(`${base}/`) || raw.startsWith(`${base}\\`)
    );
  });
  return inside ? raw : undefined;
}

export function sanitizeGetStarted(raw: unknown): HomeGetStartedState {
  const rec =
    typeof raw === "object" && raw !== null
      ? (raw as Record<string, unknown>)
      : {};
  return {
    dismissed: rec.dismissed === true,
    walkthroughOpened: rec.walkthroughOpened === true,
  };
}
