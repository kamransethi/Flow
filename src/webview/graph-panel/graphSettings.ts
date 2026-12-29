/**
 * Graph panel view settings: defaults, ranges and the sanitiser applied to
 * whatever the host restores from workspaceState (spec 125, P-06). Pure; no DOM.
 */
import type {
  GraphGroupMatchProperty,
  GraphGroupSetting,
  GraphLabelMode,
  GraphViewSettings,
} from "../../shared/messageTypes";

export type { GraphViewSettings, GraphGroupSetting, GraphLabelMode };

export interface SettingRange {
  min: number;
  max: number;
  step: number;
}

export const GRAPH_SETTING_RANGES = {
  labelSize: { min: 0.5, max: 3, step: 0.1 },
  labelFade: { min: -2, max: 2, step: 0.1 },
  nodeSize: { min: 0.5, max: 5, step: 0.1 },
  linkWidth: { min: 0, max: 5, step: 0.1 },
  neighborDepth: { min: 0, max: 3, step: 1 },
  localDepth: { min: 1, max: 3, step: 1 },
  spacing: { min: 0, max: 4, step: 0.1 },
  repel: { min: 0, max: 100, step: 1 },
  linkDistance: { min: 0, max: 100, step: 1 },
  damping: { min: 0, max: 1, step: 0.01 },
} as const satisfies Record<string, SettingRange>;

export const GRAPH_LABEL_MODES = [
  "hover",
  "zoom",
  "always",
] as const satisfies readonly GraphLabelMode[];

export const MAX_GRAPH_GROUPS = 50;

export function defaultGraphSettings(): GraphViewSettings {
  return {
    version: 1,
    viewMode: "2d",
    autoOrbit: true,
    structure: "links",
    labels: "zoom",
    sheetOpen: false,
    advancedOpen: false,
    colorBy: "type",
    show: {
      tags: true,
      attachments: false,
      images: false,
      missingNotes: true,
    },
    groups: [],
    display: {
      labelSize: 1,
      labelFade: 0,
      nodeSize: 2,
      linkWidth: 2,
      linkFlow: "forward",
      neighborDepth: 1,
      centerOnSelect: true,
      zoomOnSelect: true,
      localGraph: false,
      localDepth: 1,
      reducedMotion: false,
    },
    forces: { spacing: 1, repel: 10, linkDistance: 30, damping: 0.4 },
  };
}

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const obj = (v: unknown): Obj => (isObj(v) ? v : {});

function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === "boolean" ? v : fallback;
}

function num(v: unknown, range: SettingRange, fallback: number): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return fallback;
  const clamped = Math.min(range.max, Math.max(range.min, v));
  return range.step >= 1 ? Math.round(clamped) : clamped;
}

function oneOf<T extends string>(
  v: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  return typeof v === "string" && (allowed as readonly string[]).includes(v)
    ? (v as T)
    : fallback;
}

const MATCH_PROPERTIES: readonly GraphGroupMatchProperty[] = [
  "type",
  "path",
  "tag",
  "title",
];

function normalizeGroup(raw: unknown): GraphGroupSetting | null {
  if (!isObj(raw)) return null;
  const match = obj(raw.match);
  if (typeof raw.id !== "string" || !raw.id) return null;
  if (typeof match.value !== "string" || !match.value) return null;
  const property = oneOf(match.property, MATCH_PROPERTIES, "path");
  return {
    id: raw.id,
    label:
      typeof raw.label === "string" && raw.label
        ? raw.label
        : `${property}=${match.value}`,
    colorIndex:
      typeof raw.colorIndex === "number" && Number.isFinite(raw.colorIndex)
        ? Math.max(0, Math.trunc(raw.colorIndex))
        : 0,
    enabled: bool(raw.enabled, true),
    match: { property, value: match.value },
  };
}

/** Any stored value -> valid settings; unknown or out-of-range fields fall back to defaults. */
export function normalizeGraphSettings(raw: unknown): GraphViewSettings {
  const d = defaultGraphSettings();
  if (!isObj(raw)) return d;
  const show = obj(raw.show);
  const display = obj(raw.display);
  const forces = obj(raw.forces);
  const r = GRAPH_SETTING_RANGES;
  const groups = Array.isArray(raw.groups)
    ? raw.groups
        .map(normalizeGroup)
        .filter((g): g is GraphGroupSetting => g !== null)
        .filter((g, i, all) => all.findIndex((x) => x.id === g.id) === i)
        .slice(0, MAX_GRAPH_GROUPS)
    : d.groups;
  return {
    version: 1,
    viewMode: oneOf(raw.viewMode, ["2d", "3d"], d.viewMode),
    autoOrbit: bool(raw.autoOrbit, d.autoOrbit),
    structure: oneOf(raw.structure, ["links", "folders"], d.structure),
    labels: oneOf(raw.labels, GRAPH_LABEL_MODES, d.labels),
    sheetOpen: bool(raw.sheetOpen, d.sheetOpen),
    advancedOpen: bool(raw.advancedOpen, d.advancedOpen),
    colorBy: oneOf(raw.colorBy, ["none", "directory", "type"], d.colorBy),
    show: {
      tags: bool(show.tags, d.show.tags),
      attachments: bool(show.attachments, d.show.attachments),
      images: bool(show.images, d.show.images),
      // Spec 130 merged "Show broken links" into missing notes: a stored
      // legacy `brokenLinks: true` keeps the user's broken links visible.
      missingNotes:
        show.brokenLinks === true ||
        bool(show.missingNotes, d.show.missingNotes),
    },
    groups,
    display: {
      labelSize: num(display.labelSize, r.labelSize, d.display.labelSize),
      labelFade: num(display.labelFade, r.labelFade, d.display.labelFade),
      nodeSize: num(display.nodeSize, r.nodeSize, d.display.nodeSize),
      linkWidth: num(display.linkWidth, r.linkWidth, d.display.linkWidth),
      linkFlow: oneOf(
        display.linkFlow,
        ["forward", "off", "reverse"],
        d.display.linkFlow,
      ),
      neighborDepth: num(
        display.neighborDepth,
        r.neighborDepth,
        d.display.neighborDepth,
      ),
      centerOnSelect: bool(display.centerOnSelect, d.display.centerOnSelect),
      zoomOnSelect: bool(display.zoomOnSelect, d.display.zoomOnSelect),
      localGraph: bool(display.localGraph, d.display.localGraph),
      localDepth: num(display.localDepth, r.localDepth, d.display.localDepth),
      reducedMotion: bool(display.reducedMotion, d.display.reducedMotion),
    },
    forces: {
      spacing: num(forces.spacing, r.spacing, d.forces.spacing),
      repel: num(forces.repel, r.repel, d.forces.repel),
      linkDistance: num(
        forces.linkDistance,
        r.linkDistance,
        d.forces.linkDistance,
      ),
      damping: num(forces.damping, r.damping, d.forces.damping),
    },
  };
}

/** Next unused palette slot for a new group. */
export function nextGroupColorIndex(
  groups: readonly GraphGroupSetting[],
  paletteSize: number,
): number {
  if (paletteSize <= 0) return 0;
  const used = new Set(groups.map((g) => g.colorIndex % paletteSize));
  for (let i = 0; i < paletteSize; i++) if (!used.has(i)) return i;
  return groups.length % paletteSize;
}

/** Calls `save` once input settles, so dragging a slider is one write. */
export function createSettingsSaver(
  save: (settings: GraphViewSettings) => void,
  delayMs = 300,
  timers: {
    set: (fn: () => void, ms: number) => unknown;
    clear: (handle: unknown) => void;
  } = {
    set: (fn, ms) => setTimeout(fn, ms),
    clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  },
): { schedule: (s: GraphViewSettings) => void; flush: () => void } {
  let pending: GraphViewSettings | null = null;
  let handle: unknown = null;
  const flush = (): void => {
    if (handle !== null) timers.clear(handle);
    handle = null;
    if (pending) {
      const next = pending;
      pending = null;
      save(next);
    }
  };
  return {
    schedule: (s) => {
      pending = s;
      if (handle !== null) timers.clear(handle);
      handle = timers.set(flush, delayMs);
    },
    flush,
  };
}
