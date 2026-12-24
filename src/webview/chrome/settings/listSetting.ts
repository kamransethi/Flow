/**
 * listSetting.ts — pure model for a comma-separated setting edited as chips
 * (UX review S-14). The setting stays a string in settings.json ("a, b, c"),
 * which is what the host already parses; the UI edits it as a list.
 */

import type { SettingDef } from "../../settings/settingsPageTypes";

export type ListItemRule = NonNullable<SettingDef["listItem"]>;

/** Split on commas, trim, drop empty entries. */
export function parseCommaList(value: unknown): string[] {
  if (typeof value !== "string") return [];
  return value
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "");
}

/** The stored form: items joined with ", ". */
export function formatCommaList(items: readonly string[]): string {
  return items.join(", ");
}

/** An inline error for an item that breaks `rule`, or undefined when it is fine. */
export function validateListItem(
  item: string,
  rule: ListItemRule | undefined,
): string | undefined {
  if (
    rule === "fileExtension" &&
    !/^\.[A-Za-z0-9][A-Za-z0-9._-]*$/.test(item)
  ) {
    return `"${item}" is not a file type. File types start with a dot, for example .md`;
  }
  return undefined;
}

export interface AddListItemsResult {
  items: string[];
  /** Set when an entry was rejected; nothing is added in that case. */
  error?: string;
}

/**
 * Add the entries typed into the chip input (it may hold a pasted "a, b").
 * Duplicates are skipped. When any entry breaks the rule nothing is added,
 * so the user can correct the text in place.
 */
export function addListItems(
  current: readonly string[],
  raw: string,
  rule?: ListItemRule,
): AddListItemsResult {
  const entries = parseCommaList(raw);
  for (const entry of entries) {
    const error = validateListItem(entry, rule);
    if (error) return { items: [...current], error };
  }
  const items = [...current];
  for (const entry of entries) {
    if (!items.includes(entry)) items.push(entry);
  }
  return { items };
}
