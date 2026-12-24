/**
 * The graph's one categorical palette (spec 125, P-02/P-03). Every node
 * colour and every legend swatch comes from `resolveNodeCategory`, so the
 * canvas and the legend can never disagree (a missing-note node and the
 * "Missing note" legend entry are the same colour and shape by construction).
 *
 * Colours are read from the always-dark `--graph-*` tokens in
 * `shared/themes/graph.css`; nothing here holds a literal colour.
 */
import type { NodeInfo, GroupRule } from "../protocol";
import { matchesGroup } from "./groups";

export const GRAPH_PALETTE_TOKENS = [
  "--graph-palette-blue",
  "--graph-palette-violet",
  "--graph-palette-green",
  "--graph-palette-orange",
  "--graph-palette-teal",
  "--graph-palette-pink",
  "--graph-palette-yellow",
  "--graph-palette-sky",
] as const;

/** Names for the palette slots, in token order (group colour picker). */
export const GRAPH_PALETTE_NAMES = [
  "Blue",
  "Violet",
  "Green",
  "Orange",
  "Teal",
  "Pink",
  "Yellow",
  "Sky",
] as const;

export interface GraphPalette {
  categorical: string[];
  other: string;
  note: string;
  tag: string;
  attachment: string;
  image: string;
  /** Folder and root nodes in the Folders view (spec 171). */
  folder: string;
  /** Missing notes (spec 130): dashed ring, edge and swatch. */
  missing: string;
  active: string;
  backlink: string;
  linkActive: string;
  icon: string;
  /** Labels: unfocused, focused (hover/selection) and missing notes. */
  labelMuted: string;
  labelActive: string;
  labelMissing: string;
}

export type TokenReader = (name: string) => string;

export function readGraphPalette(read: TokenReader): GraphPalette {
  return {
    categorical: GRAPH_PALETTE_TOKENS.map((t) => read(t)),
    other: read("--graph-palette-other"),
    note: read("--graph-node"),
    tag: read("--graph-tag"),
    attachment: read("--graph-attachment"),
    image: read("--graph-image"),
    folder: read("--graph-folder"),
    missing: read("--graph-missing"),
    active: read("--graph-accent"),
    backlink: read("--graph-backlink"),
    linkActive: read("--graph-link-active"),
    icon: read("--graph-node-icon"),
    labelMuted: read("--graph-label-muted"),
    labelActive: read("--graph-label-active"),
    labelMissing: read("--graph-label-missing"),
  };
}

/** Palette slot `index`, wrapping; the note colour when the palette is empty. */
export function paletteColor(palette: GraphPalette, index: number): string {
  const n = palette.categorical.length;
  if (n === 0) return palette.note;
  return palette.categorical[((Math.trunc(index) % n) + n) % n];
}

export type GraphColorMode = "none" | "directory" | "type";

export const ROOT_DIRECTORY_KEY = "./";
export const OTHER_DIRECTORIES_KEY = "dir:*";

/** `ws::docs/a/b.md` -> `docs/a/`; a root-level file -> `./`. */
export function directoryKeyOf(nodeId: string): string {
  const sep = nodeId.lastIndexOf("::");
  const filePath = (sep === -1 ? nodeId : nodeId.slice(sep + 2)).replace(
    /\\/g,
    "/",
  );
  const slash = filePath.lastIndexOf("/");
  return slash <= 0 ? ROOT_DIRECTORY_KEY : `${filePath.slice(0, slash)}/`;
}

const FILE_TYPES = new Set(["note", "attachment", "image"]);

/** The node type every missing note carries (it drives the Filters toggle). */
export const MISSING_NODE_TYPE = "placeholder";

/** A missing note (spec 130): drawn as a dashed ring, never filled. */
export function isMissingNode(
  node: Pick<NodeInfo, "type" | "properties">,
): boolean {
  return node.type === MISSING_NODE_TYPE || node.properties?.isMissing === true;
}

/**
 * Gives the busiest folders a palette slot each (most nodes first, then by
 * name); the rest share `palette.other`. Returns folder key -> colour.
 */
export function assignDirectoryColors(
  nodes: ReadonlyArray<Pick<NodeInfo, "id" | "type" | "properties">>,
  palette: GraphPalette,
): Map<string, string> {
  const counts = new Map<string, number>();
  for (const node of nodes) {
    if (!FILE_TYPES.has(node.type) || isMissingNode(node)) continue;
    const key = directoryKeyOf(node.id);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const ordered = [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
  const colors = new Map<string, string>();
  ordered.forEach(([key], i) => {
    if (i < palette.categorical.length)
      colors.set(key, paletteColor(palette, i));
  });
  return colors;
}

export interface NodeCategory {
  key: string;
  label: string;
  color: string;
  /** How the canvas and legend draw it: a filled dot (default) or a dashed ring. */
  shape?: "ring";
}

export const MISSING_CATEGORY_KEY = "missing";

export interface CategoryContext {
  colorBy: GraphColorMode;
  palette: GraphPalette;
  directoryColors: Map<string, string>;
  groups: readonly GroupRule[];
}

const TYPE_LABELS: Record<string, string> = {
  note: "Notes",
  tag: "Tags",
  attachment: "Attachments",
  image: "Images",
  folder: "Folders",
};

function hashKey(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash << 5) - hash + value.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

function typeCategory(type: string, palette: GraphPalette): NodeCategory {
  switch (type) {
    case "note":
      return { key: "type:note", label: TYPE_LABELS.note, color: palette.note };
    case "tag":
      return { key: "type:tag", label: TYPE_LABELS.tag, color: palette.tag };
    case "attachment":
      return {
        key: "type:attachment",
        label: TYPE_LABELS.attachment,
        color: palette.attachment,
      };
    case "image":
      return {
        key: "type:image",
        label: TYPE_LABELS.image,
        color: palette.image,
      };
    case "folder":
      return {
        key: "type:folder",
        label: TYPE_LABELS.folder,
        color: palette.folder,
      };
    default:
      return {
        key: `type:${type}`,
        label: type,
        color: paletteColor(palette, hashKey(type)),
      };
  }
}

function lastMatchingGroup(
  node: NodeInfo,
  groups: readonly GroupRule[],
): GroupRule | undefined {
  let match: GroupRule | undefined;
  for (const group of groups) {
    if (group.enabled && matchesGroup(node, group)) match = group;
  }
  return match;
}

/**
 * The colour category of one node. Precedence: missing note, current note,
 * the last matching enabled group, then "Color by".
 */
export function resolveNodeCategory(
  node: NodeInfo,
  ctx: CategoryContext,
): NodeCategory {
  const { palette } = ctx;
  if (isMissingNode(node)) {
    return {
      key: MISSING_CATEGORY_KEY,
      label: "Missing note",
      color: palette.missing,
      shape: "ring",
    };
  }
  if (node.properties?.isActive === true) {
    return { key: "active", label: "Current note", color: palette.active };
  }
  const group = lastMatchingGroup(node, ctx.groups);
  if (group) {
    return { key: `group:${group.id}`, label: group.label, color: group.color };
  }
  if (ctx.colorBy === "none") {
    return { key: "type:note", label: "Notes", color: palette.note };
  }
  if (ctx.colorBy === "directory" && FILE_TYPES.has(node.type)) {
    const dir = directoryKeyOf(node.id);
    const color = ctx.directoryColors.get(dir);
    if (color === undefined) {
      return {
        key: OTHER_DIRECTORIES_KEY,
        label: "Other folders",
        color: palette.other,
      };
    }
    return {
      key: `dir:${dir}`,
      label: dir === ROOT_DIRECTORY_KEY ? "Workspace root" : dir,
      color,
    };
  }
  return typeCategory(node.type, palette);
}

export interface LegendEntry extends NodeCategory {
  count: number;
}

const TRAILING_KEYS = [OTHER_DIRECTORIES_KEY, "active", MISSING_CATEGORY_KEY];

/**
 * The colour legend for the visible nodes: one row per category with its
 * node count. Groups first (in their order), then the "Color by" categories
 * (most nodes first), then other folders, current note and missing notes.
 */
export function buildLegend(
  nodes: readonly NodeInfo[],
  ctx: CategoryContext,
): LegendEntry[] {
  const entries = new Map<string, LegendEntry>();
  for (const node of nodes) {
    const category = resolveNodeCategory(node, ctx);
    const entry = entries.get(category.key);
    if (entry) entry.count += 1;
    else entries.set(category.key, { ...category, count: 1 });
  }
  const groupOrder = new Map(ctx.groups.map((g, i) => [`group:${g.id}`, i]));
  const rank = (e: LegendEntry): number => {
    if (groupOrder.has(e.key)) return 0;
    const trailing = TRAILING_KEYS.indexOf(e.key);
    return trailing === -1 ? 1 : 2 + trailing;
  };
  return [...entries.values()].sort((a, b) => {
    const r = rank(a) - rank(b);
    if (r !== 0) return r;
    if (rank(a) === 0) {
      return (groupOrder.get(a.key) ?? 0) - (groupOrder.get(b.key) ?? 0);
    }
    return b.count - a.count || a.label.localeCompare(b.label);
  });
}
