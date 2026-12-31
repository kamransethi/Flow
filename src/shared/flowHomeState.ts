/**
 * Flow Home persisted-state rules (spec 160), shared by the host store
 * (`services/flowHomeState.ts`). Pure functions that turn untrusted stored
 * values into valid ones.
 */

import {
  isHomeSectionId,
  LEGACY_HOME_TABS,
  migrateLegacySection,
  type HomeSectionId,
  type LegacyHomeTab,
} from "./payloads/homePayloads";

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

/** Old tab -> the section of the one-column panel that replaces it. */
export const LEGACY_TAB_SECTIONS: Readonly<
  Record<LegacyHomeTab, HomeSectionId>
> = {
  note: "note",
  workspace: "share",
  skills: "docs",
  setup: "inbox",
};

/** Maps a remembered pre-one-panel tab to its new section, or undefined. */
export function migrateLegacyTab(raw: unknown): HomeSectionId | undefined {
  return typeof raw === "string" &&
    (LEGACY_HOME_TABS as readonly string[]).includes(raw)
    ? LEGACY_TAB_SECTIONS[raw as LegacyHomeTab]
    : undefined;
}

export function sanitizeHomeSection(raw: unknown): HomeSectionId {
  if (isHomeSectionId(raw)) return raw;
  return migrateLegacySection(raw) ?? "share";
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
