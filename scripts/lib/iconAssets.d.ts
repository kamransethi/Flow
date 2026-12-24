/**
 * Types for scripts/lib/iconAssets.js (plain Node build module), so Jest
 * tests can import it with type checking. Shapes follow spec 121 contract C2.
 */

/** [setId, name, tags (space-joined, lowercase), category ("" if none), phWeightsMask] */
export type IconIndexTuple = [string, string, string, string, number];

export interface IconIndexSet {
  id: string;
  label: string;
  count: number;
  categories: string[];
}

export interface IconIndexFile {
  version: number;
  sets: IconIndexSet[];
  icons: IconIndexTuple[];
  /** Per SVG set: names that render but are not offered in the picker. */
  extra: Record<string, string[]>;
}

export interface Glyph {
  body: string;
  width?: number;
  height?: number;
}

export interface GlyphSetFile {
  width: number;
  height: number;
  icons: Record<string, Glyph>;
}

/** Subset of the Iconify JSON icon/alias shape the generator reads. */
export interface IconifyIcon {
  body?: string;
  parent?: string;
  width?: number;
  height?: number;
  left?: number;
  top?: number;
  rotate?: number;
  hFlip?: boolean;
  vFlip?: boolean;
  hidden?: boolean;
}

export interface IconifyCollection {
  prefix?: string;
  width?: number;
  height?: number;
  left?: number;
  top?: number;
  icons: Record<string, IconifyIcon>;
  aliases?: Record<string, IconifyIcon>;
}

export interface CodiconMetadata {
  tags?: string[];
  category?: string;
  description?: string;
}

export interface PhosphorCoreIcon {
  name: string;
  categories?: string[];
  tags?: string[];
}

export const ICON_SET_IDS: readonly string[];
export const SVG_ICON_SET_IDS: readonly string[];
export const ICON_SET_LABELS: Record<string, string>;
export const PHOSPHOR_WEIGHTS: readonly string[];
export const ICON_ASSET_DIR: string;
export const ICON_INDEX_FILE: string;
export const NOTICE_FILE: string;
export function iconSetFileName(set: string): string;
export function resolveIconifyIcon(
  collection: IconifyCollection,
  name: string,
): Required<Glyph> | null;
export function buildGlyphSet(collection: IconifyCollection): GlyphSetFile;
export function listedIconNames(collection: IconifyCollection): string[];
export function groupPhosphorWeights(
  names: readonly string[],
): Map<string, number>;
export function parseCodiconNames(css: string): string[];
export function foldTags(
  ...sources: (string | readonly string[] | undefined)[]
): string;
export function buildCodiconEntries(
  css: string,
  metadata: Record<string, CodiconMetadata>,
): IconIndexTuple[];
export function buildPhosphorEntries(
  collection: IconifyCollection,
  coreIcons: readonly PhosphorCoreIcon[],
): IconIndexTuple[];
export function buildFontAwesomeEntries(
  set: string,
  collection: IconifyCollection,
  metadata: { categories?: Record<string, string[]> },
): IconIndexTuple[];
export function extraIconNames(
  glyphSet: GlyphSetFile,
  entries: readonly IconIndexTuple[],
): string[];
export function buildIconAssets(): {
  index: IconIndexFile;
  sets: Record<string, GlyphSetFile>;
};
export function writeIconAssets(outDir: string): { files: string[] };
