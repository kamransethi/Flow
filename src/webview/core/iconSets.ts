/**
 * Webview icon service (spec 121 C3, ADR 0007).
 *
 * Loads the build-generated icon assets from `window.flowIconAssetsBaseUri`
 * (the extension's own `dist/icons/`, so no CSP change) and renders any icon
 * id. Every load is cached for the session, concurrent callers share one
 * request, and a failed load is forgotten so the next call retries.
 *
 * SVG markup only ever comes from our generated glyph files (trusted). It is
 * parsed once per icon with DOMParser into a detached template; each render
 * gets a fresh clone.
 */

import "./iconSets.css";
import {
  ICON_INDEX_FILE,
  ICON_SET_IDS,
  iconSetFileName,
  parseIconId,
  type IconSetId,
  type SvgIconSetId,
} from "../../shared/iconRef";

export interface IconIndexSet {
  id: IconSetId;
  label: string;
  count: number;
  categories: string[];
}

/** `[setId, name, tags (space-joined), category ("" if none), phWeightsMask]` */
export type IconIndexEntry = [IconSetId, string, string, string, number];

export interface IconIndex {
  version: number;
  sets: IconIndexSet[];
  icons: IconIndexEntry[];
}

export interface IconGlyph {
  body: string;
  width?: number;
  height?: number;
}

export interface IconSetGlyphs {
  width: number;
  height: number;
  icons: Record<string, IconGlyph>;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const MISSING_ICON_CODICON = "question";

let indexPromise: Promise<IconIndex> | null = null;
const setPromises = new Map<SvgIconSetId, Promise<IconSetGlyphs>>();
const loadedSets = new Map<SvgIconSetId, IconSetGlyphs>();
const svgTemplates = new Map<string, SVGElement | null>();

function assetUrl(file: string): string {
  const base = window.flowIconAssetsBaseUri;
  if (!base) throw new Error("Icon assets unavailable: no asset base URI");
  return `${base.replace(/\/+$/, "")}/${file}`;
}

async function fetchJson(file: string): Promise<unknown> {
  const response = await fetch(assetUrl(file));
  if (!response.ok) {
    throw new Error(`Failed to load ${file} (HTTP ${response.status})`);
  }
  return response.json();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toIndex(raw: unknown): IconIndex {
  if (!isRecord(raw) || !Array.isArray(raw.sets) || !Array.isArray(raw.icons)) {
    throw new Error("Malformed icon index");
  }
  const known = new Set<string>(ICON_SET_IDS);
  const icons = raw.icons.filter(
    (e: unknown): e is IconIndexEntry =>
      Array.isArray(e) &&
      e.length >= 5 &&
      known.has(String(e[0])) &&
      typeof e[1] === "string" &&
      typeof e[2] === "string" &&
      typeof e[3] === "string" &&
      typeof e[4] === "number",
  );
  const sets = raw.sets.filter(
    (s: unknown): s is IconIndexSet =>
      isRecord(s) && known.has(String(s.id)) && Array.isArray(s.categories),
  );
  return { version: Number(raw.version) || 1, sets, icons };
}

function toGlyphs(raw: unknown): IconSetGlyphs {
  if (!isRecord(raw) || !isRecord(raw.icons)) {
    throw new Error("Malformed icon set file");
  }
  return {
    width: typeof raw.width === "number" ? raw.width : 16,
    height: typeof raw.height === "number" ? raw.height : 16,
    icons: raw.icons as Record<string, IconGlyph>,
  };
}

/** Search index (all sets). Cached, in-flight de-duplicated, retried after failure. */
export function loadIconIndex(): Promise<IconIndex> {
  if (!indexPromise) {
    const pending = fetchJson(ICON_INDEX_FILE).then(toIndex);
    indexPromise = pending;
    pending.catch(() => {
      if (indexPromise === pending) indexPromise = null;
    });
  }
  return indexPromise;
}

/** Glyph data for one SVG set. Same caching rules as {@link loadIconIndex}. */
export function loadIconSet(set: SvgIconSetId): Promise<IconSetGlyphs> {
  let pending = setPromises.get(set);
  if (!pending) {
    const request = fetchJson(iconSetFileName(set)).then((raw) => {
      const glyphs = toGlyphs(raw);
      loadedSets.set(set, glyphs);
      return glyphs;
    });
    pending = request;
    setPromises.set(set, request);
    request.catch(() => {
      if (setPromises.get(set) === request) setPromises.delete(set);
    });
  }
  return pending;
}

/** The set's glyphs if already loaded, without triggering a fetch. */
export function getLoadedIconSet(set: SvgIconSetId): IconSetGlyphs | undefined {
  return loadedSets.get(set);
}

function buildSvgTemplate(
  glyphs: IconSetGlyphs,
  name: string,
): SVGElement | null {
  const glyph = glyphs.icons[name];
  if (!glyph || typeof glyph.body !== "string") return null;
  const w = glyph.width ?? glyphs.width;
  const h = glyph.height ?? glyphs.height;
  const markup =
    `<svg xmlns="${SVG_NS}" viewBox="0 0 ${w} ${h}" width="1em" height="1em" ` +
    `fill="currentColor" aria-hidden="true" focusable="false">${glyph.body}</svg>`;
  const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
  const root = doc.documentElement;
  if (
    root.namespaceURI !== SVG_NS ||
    doc.getElementsByTagName("parsererror").length
  ) {
    return null;
  }
  const node: Node = document.importNode(root, true);
  return node instanceof SVGElement ? node : null;
}

/**
 * A fresh `<svg>` for `set:name`, or null if the set isn't loaded yet or
 * has no such icon.
 */
export function createSvgIcon(
  set: SvgIconSetId,
  name: string,
): SVGElement | null {
  const glyphs = loadedSets.get(set);
  if (!glyphs) return null;
  const key = `${set}:${name}`;
  let template = svgTemplates.get(key);
  if (template === undefined) {
    template = buildSvgTemplate(glyphs, name);
    svgTemplates.set(key, template);
  }
  return template ? (template.cloneNode(true) as SVGElement) : null;
}

function markMissing(el: HTMLElement, id: string): void {
  el.classList.add("icon-missing");
  el.title = id;
  el.replaceChildren();
  const glyph = document.createElement("i");
  glyph.className = `codicon codicon-${MISSING_ICON_CODICON}`;
  glyph.setAttribute("aria-hidden", "true");
  el.appendChild(glyph);
}

function svgHost(id: string, className?: string): HTMLElement {
  const el = document.createElement("span");
  el.className = className ? `icon-svg ${className}` : "icon-svg";
  el.dataset.iconId = id;
  return el;
}

/**
 * Renders an icon id. Synchronous and never throws:
 * - codicon → `<i class="codicon codicon-NAME">`
 * - SVG set → a 1em placeholder filled with an inline `<svg>` once the set
 *   loads (immediately if already cached)
 * - unparseable id, unknown name or failed load → missing-icon glyph with
 *   `title` = the id.
 */
export function renderIcon(id: string, className?: string): HTMLElement {
  const ref = parseIconId(id);
  if (ref?.set === "codicon") {
    const i = document.createElement("i");
    i.className = `codicon codicon-${ref.name}${className ? ` ${className}` : ""}`;
    return i;
  }
  const el = svgHost(id, className);
  if (!ref) {
    markMissing(el, id);
    return el;
  }
  const set = ref.set;
  const name = ref.name;
  const fill = (): void => {
    const svg = createSvgIcon(set, name);
    if (svg) el.replaceChildren(svg);
    else markMissing(el, id);
  };
  if (loadedSets.has(set)) {
    fill();
  } else {
    loadIconSet(set).then(fill, () => markMissing(el, id));
  }
  return el;
}

/** Test seam: drop every cached asset and in-flight request. */
export function resetIconSetsForTests(): void {
  indexPromise = null;
  setPromises.clear();
  loadedSets.clear();
  svgTemplates.clear();
}
