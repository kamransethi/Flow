/**
 * Settings page ids and deep-link targets, shared by the extension host
 * (`openSettingsPanel`) and the webview (`openSettingsOverlay`, the panel).
 * Pure helpers only; no vscode or DOM access.
 */

export const SETTINGS_PAGE_IDS = [
  "editor",
  "ai",
  "media",
  "export",
  "import",
  "indexer",
  "doctor",
  "quick-prompts",
] as const;

export type SettingsPageId = (typeof SETTINGS_PAGE_IDS)[number];

/** Where a "Modified in Workspace" value comes from. */
export type SettingOverrideScope = "workspace" | "workspaceFolder";

/** A deep link into the Settings surface. Both parts are optional. */
export interface SettingsTarget {
  page?: SettingsPageId;
  /** Setting key without the `flow.` prefix. */
  anchor?: string;
}

const KEY_PREFIX = "flow.";
const MAX_ANCHOR_LENGTH = 200;

/** Spellings other code is allowed to use for a page id. */
const PAGE_ALIASES: Record<string, SettingsPageId> = {
  quickprompts: "quick-prompts",
  quick_prompts: "quick-prompts",
  index: "indexer",
  graph: "indexer",
};

export function normalizeSettingsPageId(
  value: unknown,
): SettingsPageId | undefined {
  if (typeof value !== "string") return undefined;
  const id = value.trim();
  if ((SETTINGS_PAGE_IDS as readonly string[]).includes(id)) {
    return id as SettingsPageId;
  }
  return PAGE_ALIASES[id.toLowerCase()];
}

export function normalizeSettingsAnchor(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  let anchor = value.trim();
  if (anchor.startsWith(KEY_PREFIX)) anchor = anchor.slice(KEY_PREFIX.length);
  if (!anchor || anchor.length > MAX_ANCHOR_LENGTH) return undefined;
  return anchor;
}

/**
 * Accepts anything a caller (command argument, message payload) might pass and
 * returns only the valid parts, so a bad value degrades to "open the panel".
 */
export function normalizeSettingsTarget(raw: unknown): SettingsTarget {
  if (typeof raw === "string") {
    const page = normalizeSettingsPageId(raw);
    return page ? { page } : {};
  }
  if (!raw || typeof raw !== "object") return {};
  const { page, anchor } = raw as Record<string, unknown>;
  const target: SettingsTarget = {};
  const pageId = normalizeSettingsPageId(page);
  if (pageId) target.page = pageId;
  const anchorKey = normalizeSettingsAnchor(anchor);
  if (anchorKey) target.anchor = anchorKey;
  return target;
}

/** Reads `?page=ai&anchor=ideAgentModel` (the standalone tab's address). */
export function parseSettingsTargetFromSearch(search: string): SettingsTarget {
  const params = new URLSearchParams(search);
  return normalizeSettingsTarget({
    page: params.get("page"),
    anchor: params.get("anchor"),
  });
}
