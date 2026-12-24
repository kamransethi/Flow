/**
 * Icon picker persisted state rules (spec 121 C5), shared by the host store
 * (`services/iconPickerState.ts`) and the webview cache
 * (`webview/core/iconPickerState.ts`) so both sides agree on validity.
 * Pure functions.
 *
 * Two parts:
 * - recents: extension-wide MRU icon ids (order, dedupe, cap);
 * - views: the last tab + Phosphor weight per picker caller context.
 */

import {
  ICON_PICKER_CONTEXTS,
  PHOSPHOR_WEIGHTS,
  parseIconId,
  type IconPickerContext,
  type PhosphorWeight,
} from "./iconRef";

/** Most-recently-used icon ids kept, extension-wide. */
export const ICON_RECENTS_LIMIT = 24;

/** Picker tabs: "All" plus one per set family, in display order. */
export const ICON_PICKER_TAB_IDS = ["all", "ph", "fa6", "codicon"] as const;
export type IconPickerTabId = (typeof ICON_PICKER_TAB_IDS)[number];

/** The part of a picker's view remembered per caller context. */
export interface IconPickerView {
  tab: IconPickerTabId;
  weight: PhosphorWeight;
}

export type IconPickerViews = Partial<
  Record<IconPickerContext, IconPickerView>
>;

/** Everything the host persists for the picker. */
export interface IconPickerState {
  ids: string[];
  views: IconPickerViews;
}

/**
 * Normalizes an untrusted value (globalState, a message payload) into a
 * recents list: strings that parse as icon ids, de-duplicated, capped.
 */
export function sanitizeIconRecents(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || out.includes(item)) continue;
    if (!parseIconId(item)) continue;
    out.push(item);
    if (out.length === ICON_RECENTS_LIMIT) break;
  }
  return out;
}

/** Moves `id` to the front (MRU). Invalid ids leave the list unchanged. */
export function addIconRecent(ids: readonly string[], id: string): string[] {
  if (!parseIconId(id)) return [...ids];
  return sanitizeIconRecents([id, ...ids.filter((x) => x !== id)]);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isIconPickerContext(
  value: unknown,
): value is IconPickerContext {
  return (
    typeof value === "string" &&
    (ICON_PICKER_CONTEXTS as readonly string[]).includes(value)
  );
}

/** A `{ tab, weight }` with a known tab and weight, else null. */
export function sanitizeIconPickerView(value: unknown): IconPickerView | null {
  if (!isRecord(value)) return null;
  const tab = ICON_PICKER_TAB_IDS.find((t) => t === value.tab);
  const weight = PHOSPHOR_WEIGHTS.find((w) => w === value.weight);
  return tab && weight ? { tab, weight } : null;
}

/** Keeps entries whose key is a known context and whose view is valid. */
export function sanitizeIconPickerViews(value: unknown): IconPickerViews {
  const out: IconPickerViews = {};
  if (!isRecord(value)) return out;
  for (const context of ICON_PICKER_CONTEXTS) {
    const view = sanitizeIconPickerView(value[context]);
    if (view) out[context] = view;
  }
  return out;
}

/**
 * Returns a copy with `context`'s view replaced. An unknown context or an
 * invalid view leaves the views unchanged.
 */
export function setIconPickerView(
  views: IconPickerViews,
  context: unknown,
  view: unknown,
): IconPickerViews {
  const clean = sanitizeIconPickerView(view);
  if (!isIconPickerContext(context) || !clean) return { ...views };
  return { ...views, [context]: clean };
}

/** Normalizes an untrusted `{ ids, views }` payload. */
export function sanitizeIconPickerState(value: unknown): IconPickerState {
  if (!isRecord(value)) return { ids: [], views: {} };
  return {
    ids: sanitizeIconRecents(value.ids),
    views: sanitizeIconPickerViews(value.views),
  };
}
