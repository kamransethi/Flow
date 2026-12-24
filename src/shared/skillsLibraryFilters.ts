/**
 * Skills Library remembered filters (spec 162): the stored shape and the pure
 * sanitiser shared by the host service and the webview. The search query is
 * deliberately not part of it: a stale search hides skills and confuses.
 */

export const SAVED_SKILL_FILTERS_VERSION = 1;
const MAX_VALUE_LENGTH = 200;

export interface SavedSkillFilters {
  schema: typeof SAVED_SKILL_FILTERS_VERSION;
  source: string;
  lifecycle: string;
  risk: string;
  audience: string;
  installedOnly: boolean;
  /** The category rail value; "" is All skills. */
  category: string;
}

export const DEFAULT_SAVED_SKILL_FILTERS: SavedSkillFilters = {
  schema: SAVED_SKILL_FILTERS_VERSION,
  source: "",
  lifecycle: "",
  risk: "",
  audience: "",
  installedOnly: false,
  category: "",
};

const text = (raw: unknown): string =>
  typeof raw === "string" && raw.length <= MAX_VALUE_LENGTH ? raw : "";

/** Anything stored that isn't the expected shape falls back to defaults. */
export function sanitizeSavedSkillFilters(raw: unknown): SavedSkillFilters {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ...DEFAULT_SAVED_SKILL_FILTERS };
  }
  const rec = raw as Record<string, unknown>;
  return {
    schema: SAVED_SKILL_FILTERS_VERSION,
    source: text(rec.source),
    lifecycle: text(rec.lifecycle),
    risk: text(rec.risk),
    audience: text(rec.audience),
    installedOnly: rec.installedOnly === true,
    category: text(rec.category),
  };
}
