/**
 * Pure model for the shared Combobox: option shape, matching, highlighting,
 * grouping and keyboard movement. `uiDomCombobox.ts` renders it; the React
 * `Combobox` wraps that builder, so both behave identically.
 */

export interface ComboboxOption {
  value: string;
  label: string;
  /** Secondary text shown after the label. Also matched. */
  description?: string;
  /** Section heading; options with the same group are shown together. */
  group?: string;
  /** Small marker after the label, e.g. "linked". */
  badge?: string;
  /** Accessible name for the badge when its visible text is terse. */
  badgeLabel?: string;
  /** Extra search terms that match without being shown. */
  keywords?: readonly string[];
  disabled?: boolean;
}

export interface LabelPart {
  text: string;
  match: boolean;
}

/** Start and end of the first case-insensitive occurrence of `query` in `text`. */
function findRange(text: string, query: string): [number, number] | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const at = text.toLowerCase().indexOf(q);
  return at < 0 ? null : [at, at + q.length];
}

/** Lower is better; null means no match. Label prefix, label substring, then hidden terms. */
function rank(option: ComboboxOption, query: string): number | null {
  if (!query.trim()) return 0;
  const inLabel = findRange(option.label, query);
  if (inLabel) return inLabel[0] === 0 ? 0 : 1;
  if (findRange(option.description ?? "", query)) return 2;
  if (findRange(option.value, query)) return 3;
  if (option.keywords?.some((k) => findRange(k, query))) return 4;
  return null;
}

/** Matching options, best matches first; equal ranks keep their original order. */
export function filterOptions(
  options: readonly ComboboxOption[],
  query: string,
): ComboboxOption[] {
  return options
    .map((option, index) => ({ option, index, r: rank(option, query) }))
    .filter((x): x is typeof x & { r: number } => x.r !== null)
    .sort((a, b) => a.r - b.r || a.index - b.index)
    .map((x) => x.option);
}

/** The label split around the matched text, for highlighting. */
export function labelParts(label: string, query: string): LabelPart[] {
  const range = findRange(label, query);
  if (!range) return [{ text: label, match: false }];
  const [start, end] = range;
  return [
    { text: label.slice(0, start), match: false },
    { text: label.slice(start, end), match: true },
    { text: label.slice(end), match: false },
  ].filter((p) => p.text !== "");
}

export interface OptionGroup {
  group?: string;
  options: ComboboxOption[];
}

/** Options gathered under their group, in order of first appearance. */
export function groupOptions(
  options: readonly ComboboxOption[],
): OptionGroup[] {
  const groups: OptionGroup[] = [];
  const byName = new Map<string, OptionGroup>();
  for (const option of options) {
    const key = option.group ?? "";
    let g = byName.get(key);
    if (!g) {
      g = { group: option.group, options: [] };
      byName.set(key, g);
      groups.push(g);
    }
    g.options.push(option);
  }
  return groups;
}

export type ComboboxMoveKey = "ArrowDown" | "ArrowUp" | "Home" | "End";

/** Next active index over `options`, skipping disabled ones. -1 when none can be active. */
export function moveActive(
  current: number,
  key: ComboboxMoveKey,
  options: readonly Pick<ComboboxOption, "disabled">[],
): number {
  const enabled = options
    .map((o, i) => (o.disabled ? -1 : i))
    .filter((i) => i >= 0);
  if (enabled.length === 0) return -1;
  if (key === "Home") return enabled[0];
  if (key === "End") return enabled[enabled.length - 1];
  const pos = enabled.indexOf(current);
  if (key === "ArrowDown") {
    return enabled[pos < 0 ? 0 : (pos + 1) % enabled.length];
  }
  return enabled[
    pos < 0 ? enabled.length - 1 : (pos - 1 + enabled.length) % enabled.length
  ];
}
