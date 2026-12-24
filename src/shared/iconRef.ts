/**
 * Icon identity shared by the webview (picker, panels), the markdown linter
 * and the build-time asset generator. Pure functions, no imports.
 *
 * Two string forms exist:
 * - Icon id (stored in node attrs, recents, the search index):
 *   bare `check` for a codicon, `set:name` for every other set.
 * - Markdown shortcode (on disk): `:check:` for a codicon,
 *   `:icon[set:name]:` for every other set.
 */

export const ICON_SET_IDS = [
  "codicon",
  "ph",
  "fa6-solid",
  "fa6-regular",
  "fa6-brands",
] as const;

export type IconSetId = (typeof ICON_SET_IDS)[number];
export type SvgIconSetId = Exclude<IconSetId, "codicon">;

export const SVG_ICON_SET_IDS: readonly SvgIconSetId[] = ICON_SET_IDS.filter(
  (s): s is SvgIconSetId => s !== "codicon",
);

export interface IconRef {
  set: IconSetId;
  name: string;
}

export const ICON_SET_LABELS: Record<IconSetId, string> = {
  codicon: "Codicons",
  ph: "Phosphor",
  "fa6-solid": "Font Awesome Solid",
  "fa6-regular": "Font Awesome Regular",
  "fa6-brands": "Font Awesome Brands",
};

/** Order sets are shown in every picker: Phosphor, Font Awesome, Codicons. */
export const ICON_SET_DISPLAY_ORDER: readonly IconSetId[] = [
  "ph",
  "fa6-solid",
  "fa6-regular",
  "fa6-brands",
  "codicon",
];

/** `sets` de-duplicated and sorted into {@link ICON_SET_DISPLAY_ORDER}. */
export function sortIconSets(sets: readonly IconSetId[]): IconSetId[] {
  return ICON_SET_DISPLAY_ORDER.filter((s) => sets.includes(s));
}

/** Picker callers that each remember their own last view. */
export const ICON_PICKER_CONTEXTS = [
  "panels",
  "frontmatter",
  "quickPrompts",
  "default",
] as const;
export type IconPickerContext = (typeof ICON_PICKER_CONTEXTS)[number];

/** Directory under `dist/` holding the generated icon assets. */
export const ICON_ASSET_DIR = "icons";
/** Search index file name inside {@link ICON_ASSET_DIR}. */
export const ICON_INDEX_FILE = "index.json";

/** File name of an SVG set's glyph data inside {@link ICON_ASSET_DIR}. */
export function iconSetFileName(set: SvgIconSetId): string {
  return `${set}.json`;
}

const CODICON_NAME = "[a-z][a-z0-9-]*";
const SET_NAME = "[a-z0-9][a-z0-9-]*";
const SET_ID = "[a-z][a-z0-9-]*";

const BARE_ID_RE = new RegExp(`^${CODICON_NAME}$`);
const QUALIFIED_ID_RE = new RegExp(`^(${SET_ID}):(${SET_NAME})$`);
const CODICON_SHORTCODE_RE = new RegExp(`^:(${CODICON_NAME}):$`);
const SET_SHORTCODE_RE = new RegExp(`^:icon\\[(${SET_ID}):(${SET_NAME})\\]:$`);

/**
 * Unanchored source matching either shortcode form, for scanners (linter).
 * Group 1: bare codicon name. Groups 2/3: set and name of the bracket form.
 */
export const ICON_SHORTCODE_SOURCE = `:(?:(${CODICON_NAME})|icon\\[(${SET_ID}):(${SET_NAME})\\]):`;

export function isIconSetId(value: string): value is IconSetId {
  return (ICON_SET_IDS as readonly string[]).includes(value);
}

function ref(set: string, name: string): IconRef | null {
  return isIconSetId(set) ? { set, name } : null;
}

/** `check` → codicon, `ph:rocket` → Phosphor. Unknown sets → null. */
export function parseIconId(id: string): IconRef | null {
  if (BARE_ID_RE.test(id)) return { set: "codicon", name: id };
  const m = QUALIFIED_ID_RE.exec(id);
  if (!m) return null;
  const parsed = ref(m[1], m[2]);
  if (parsed?.set === "codicon" && !BARE_ID_RE.test(parsed.name)) return null;
  return parsed;
}

/** Codicons serialize bare (back-compat); every other set as `set:name`. */
export function formatIconId(r: IconRef): string {
  return r.set === "codicon" ? r.name : `${r.set}:${r.name}`;
}

/** `:check:` or `:icon[ph:rocket]:` → ref. Anything else → null. */
export function parseIconShortcode(text: string): IconRef | null {
  const bare = CODICON_SHORTCODE_RE.exec(text);
  if (bare) return { set: "codicon", name: bare[1] };
  const m = SET_SHORTCODE_RE.exec(text);
  return m ? parseIconId(`${m[1]}:${m[2]}`) : null;
}

export function formatIconShortcode(r: IconRef): string {
  return r.set === "codicon" ? `:${r.name}:` : `:icon[${r.set}:${r.name}]:`;
}

export const PHOSPHOR_WEIGHTS = [
  "regular",
  "thin",
  "light",
  "bold",
  "fill",
  "duotone",
] as const;
export type PhosphorWeight = (typeof PHOSPHOR_WEIGHTS)[number];

/** Splits a Phosphor icon name into its base name and weight suffix. */
export function phosphorWeight(name: string): {
  base: string;
  weight: PhosphorWeight;
} {
  for (const w of PHOSPHOR_WEIGHTS) {
    if (w !== "regular" && name.endsWith(`-${w}`)) {
      return { base: name.slice(0, -(w.length + 1)), weight: w };
    }
  }
  return { base: name, weight: "regular" };
}
