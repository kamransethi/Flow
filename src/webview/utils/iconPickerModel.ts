/**
 * Pure model for the icon picker (spec 121 FR-001..FR-005): tabs, the
 * Phosphor one-weight view, search ranking and grouping, row layout for the
 * virtualized grid, the visible-row window and keyboard movement. No DOM.
 */

import {
  ICON_SET_LABELS,
  PHOSPHOR_WEIGHTS,
  parseIconId,
  phosphorWeight,
  sortIconSets,
  type IconSetId,
  type PhosphorWeight,
} from "../../shared/iconRef";
import type {
  IconPickerTabId,
  IconPickerView,
} from "../../shared/iconPickerState";
import type { IconIndex } from "../core/iconSets";

export type IconTabId = IconPickerTabId;

export interface IconTab {
  id: IconTabId;
  label: string;
  sets: IconSetId[];
}

export interface PickerIcon {
  /** Icon id as stored (`check`, `ph:rocket-bold`). */
  id: string;
  set: IconSetId;
  name: string;
  tags: string;
  category: string;
}

export interface IconSection {
  /** `"recent"` or the set id. */
  key: string;
  label: string;
  /** Owning set; null for the mixed Recent section. */
  set: IconSetId | null;
  icons: PickerIcon[];
}

export type IconRow =
  | { kind: "header"; label: string; set: IconSetId | null }
  | { kind: "icons"; start: number; icons: PickerIcon[] }
  | { kind: "status"; set: IconSetId }
  | { kind: "empty" };

export type SetLoadState = "ok" | "error";

const FAMILY_LABELS: Record<Exclude<IconTabId, "all">, string> = {
  codicon: "Codicons",
  ph: "Phosphor",
  fa6: "Font Awesome",
};

export function setFamily(set: IconSetId): Exclude<IconTabId, "all"> {
  if (set === "codicon") return "codicon";
  if (set === "ph") return "ph";
  return "fa6";
}

/**
 * "All" plus one tab per set family present in `sets`, in display order
 * (Phosphor, Font Awesome, Codicons) whatever the caller's order.
 */
export function buildTabs(sets: readonly IconSetId[]): IconTab[] {
  const ordered = sortIconSets(sets);
  const tabs: IconTab[] = [{ id: "all", label: "All", sets: [...ordered] }];
  for (const set of ordered) {
    const family = setFamily(set);
    const existing = tabs.find((t) => t.id === family);
    if (existing) existing.sets.push(set);
    else tabs.push({ id: family, label: FAMILY_LABELS[family], sets: [set] });
  }
  return tabs;
}

/** Sorted categories of the tab's sets (none for "All"). */
export function categoriesForTab(index: IconIndex, tab: IconTab): string[] {
  if (tab.id === "all") return [];
  const out = new Set<string>();
  for (const s of index.sets) {
    if (tab.sets.includes(s.id)) s.categories.forEach((c) => c && out.add(c));
  }
  return [...out].sort();
}

/** The tab and Phosphor weight a picker opens with. */
export interface InitialView {
  tab: IconTabId;
  weight: PhosphorWeight;
}

/**
 * Where a picker opens (spec 121 FR-011). `tabs` from {@link buildTabs}.
 * - Single-family pickers (no tab strip): their only family; weight from a
 *   Phosphor `current`, else regular. The remembered view is ignored.
 * - `current` parses to an icon of an offered set: that icon's family tab
 *   (current wins); weight from it if Phosphor, else the remembered weight.
 * - Otherwise the remembered view; a remembered tab this caller doesn't
 *   offer falls back to All (the remembered weight is kept).
 * - Nothing remembered: All + regular.
 */
export function resolveInitialView(
  tabs: readonly IconTab[],
  current: string | null,
  remembered: IconPickerView | null,
): InitialView {
  const ref = current ? parseIconId(current) : null;
  const offered = ref && tabs[0].sets.includes(ref.set) ? ref : null;
  const currentWeight =
    offered?.set === "ph" ? phosphorWeight(offered.name).weight : null;
  if (tabs.length <= 2) {
    return { tab: tabs[1]?.id ?? "all", weight: currentWeight ?? "regular" };
  }
  if (offered) {
    return {
      tab: setFamily(offered.set),
      weight: currentWeight ?? remembered?.weight ?? "regular",
    };
  }
  if (remembered) {
    const known = tabs.some((t) => t.id === remembered.tab);
    return { tab: known ? remembered.tab : "all", weight: remembered.weight };
  }
  return { tab: "all", weight: "regular" };
}

function phosphorName(base: string, weight: PhosphorWeight): string {
  return weight === "regular" ? base : `${base}-${weight}`;
}

/**
 * Index entries of `sets` as pickable icons. Phosphor shows only `weight`
 * (bases lacking that weight are skipped).
 */
export function iconsForView(
  index: IconIndex,
  sets: readonly IconSetId[],
  weight: PhosphorWeight,
): PickerIcon[] {
  const bit = 1 << PHOSPHOR_WEIGHTS.indexOf(weight);
  const out: PickerIcon[] = [];
  for (const [set, base, tags, category, mask] of index.icons) {
    if (!sets.includes(set)) continue;
    let name = base;
    if (set === "ph") {
      if (!(mask & bit)) continue;
      name = phosphorName(base, weight);
    }
    out.push({
      id: set === "codicon" ? name : `${set}:${name}`,
      set,
      name,
      tags,
      category,
    });
  }
  return out;
}

/**
 * Search rank: 0 exact name, 1 name prefix, 2 name contains, 3 every query
 * word found in name or tags; -1 no match. Spaces in the query match name
 * hyphens. `query` must already be trimmed + lowercased.
 */
export function rankIcon(icon: PickerIcon, query: string): number {
  const nameQuery = query.replace(/\s+/g, "-");
  const name = icon.name;
  if (name === nameQuery) return 0;
  if (name.startsWith(nameQuery)) return 1;
  if (name.includes(nameQuery)) return 2;
  const haystack = `${name} ${icon.tags}`;
  const words = query.split(/\s+/).filter(Boolean);
  return words.length > 0 && words.every((w) => haystack.includes(w)) ? 3 : -1;
}

function rankAndSort(icons: PickerIcon[], query: string): PickerIcon[] {
  const ranked: { icon: PickerIcon; rank: number }[] = [];
  for (const icon of icons) {
    const rank = rankIcon(icon, query);
    if (rank >= 0) ranked.push({ icon, rank });
  }
  ranked.sort(
    (a, b) =>
      a.rank - b.rank ||
      a.icon.name.length - b.icon.name.length ||
      (a.icon.name < b.icon.name ? -1 : a.icon.name > b.icon.name ? 1 : 0),
  );
  return ranked.map((r) => r.icon);
}

function recentIcon(id: string, sets: readonly IconSetId[]): PickerIcon | null {
  const ref = parseIconId(id);
  if (!ref || !sets.includes(ref.set)) return null;
  return { id, set: ref.set, name: ref.name, tags: "", category: "" };
}

export interface SectionQuery {
  index: IconIndex;
  /** Sets in view (the active tab's sets). */
  sets: readonly IconSetId[];
  query: string;
  /** "" = all categories. */
  category: string;
  weight: PhosphorWeight;
  recents: readonly string[];
}

/**
 * Sections to show, one per set in display order (Phosphor, Font Awesome,
 * Codicons; empty sets dropped). With an empty query and no category, a
 * Recent section comes first.
 */
export function buildSections(q: SectionQuery): IconSection[] {
  const query = q.query.trim().toLowerCase();
  const sections: IconSection[] = [];
  if (!query && !q.category) {
    const recents = q.recents
      .map((id) => recentIcon(id, q.sets))
      .filter((i): i is PickerIcon => i !== null);
    if (recents.length) {
      sections.push({
        key: "recent",
        label: "Recent",
        set: null,
        icons: recents,
      });
    }
  }
  const all = iconsForView(q.index, q.sets, q.weight);
  for (const set of sortIconSets(q.sets)) {
    let icons = all.filter((i) => i.set === set);
    if (q.category) icons = icons.filter((i) => i.category === q.category);
    if (query) icons = rankAndSort(icons, query);
    if (icons.length) {
      sections.push({ key: set, label: ICON_SET_LABELS[set], set, icons });
    }
  }
  return sections;
}

/**
 * Flattens sections into fixed-height rows: a header row per section, then
 * the icons chunked into `columns`-wide rows. A section whose set failed to
 * load gets one status row instead of icons. Returns the flat icon list
 * (keyboard order) alongside.
 */
export function layoutRows(
  sections: readonly IconSection[],
  columns: number,
  setState: (set: IconSetId) => SetLoadState,
): { rows: IconRow[]; icons: PickerIcon[] } {
  const rows: IconRow[] = [];
  const icons: PickerIcon[] = [];
  for (const section of sections) {
    rows.push({ kind: "header", label: section.label, set: section.set });
    if (section.set && setState(section.set) === "error") {
      rows.push({ kind: "status", set: section.set });
      continue;
    }
    const usable = section.set
      ? section.icons
      : section.icons.filter((i) => setState(i.set) !== "error");
    for (let i = 0; i < usable.length; i += columns) {
      const chunk = usable.slice(i, i + columns);
      rows.push({ kind: "icons", start: icons.length, icons: chunk });
      icons.push(...chunk);
    }
  }
  if (rows.length === 0) rows.push({ kind: "empty" });
  return { rows, icons };
}

/** Rows to render (`end` exclusive) for a scroll position, with overscan. */
export function visibleRange(
  scrollTop: number,
  viewportHeight: number,
  rowHeight: number,
  rowCount: number,
  overscan: number,
): { start: number; end: number } {
  if (rowCount <= 0) return { start: 0, end: 0 };
  const first = Math.max(0, Math.floor(scrollTop / rowHeight));
  const last = Math.ceil((scrollTop + viewportHeight) / rowHeight);
  return {
    start: Math.min(rowCount, Math.max(0, first - overscan)),
    end: Math.min(rowCount, Math.max(last, first + 1) + overscan),
  };
}

/** Index of the row holding flat icon `index`, or -1. */
export function rowOfIndex(rows: readonly IconRow[], index: number): number {
  return rows.findIndex(
    (r) =>
      r.kind === "icons" &&
      index >= r.start &&
      index < r.start + r.icons.length,
  );
}

export type GridKey =
  | "ArrowLeft"
  | "ArrowRight"
  | "ArrowUp"
  | "ArrowDown"
  | "Home"
  | "End"
  | "PageUp"
  | "PageDown";

export function isGridKey(key: string): key is GridKey {
  return [
    "ArrowLeft",
    "ArrowRight",
    "ArrowUp",
    "ArrowDown",
    "Home",
    "End",
    "PageUp",
    "PageDown",
  ].includes(key);
}

/**
 * Next focused icon for a navigation key. Up/Down/PageUp/PageDown keep the
 * column across icon rows (clamped into shorter rows, crossing section
 * headers); `pageRows` is the number of icon rows per page. `index` -1
 * (nothing focused) moves to the first icon.
 */
export function moveIndex(
  rows: readonly IconRow[],
  count: number,
  index: number,
  key: GridKey,
  pageRows: number,
): number {
  if (count <= 0) return -1;
  if (index < 0 || index >= count) return 0;
  switch (key) {
    case "ArrowLeft":
      return Math.max(0, index - 1);
    case "ArrowRight":
      return Math.min(count - 1, index + 1);
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      break;
  }
  const iconRows = rows.filter(
    (r): r is Extract<IconRow, { kind: "icons" }> => r.kind === "icons",
  );
  const at = iconRows.findIndex(
    (r) => index >= r.start && index < r.start + r.icons.length,
  );
  if (at < 0) return index;
  const step = Math.max(1, pageRows);
  const delta =
    key === "ArrowUp"
      ? -1
      : key === "ArrowDown"
        ? 1
        : key === "PageUp"
          ? -step
          : step;
  const target =
    iconRows[Math.min(iconRows.length - 1, Math.max(0, at + delta))];
  const column = index - iconRows[at].start;
  return target.start + Math.min(column, target.icons.length - 1);
}
