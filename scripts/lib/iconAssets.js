/**
 * Build-time icon asset generator (spec 121, FR-040, contract C2).
 *
 * Reads the pinned icon devDependencies and writes `dist/icons/`:
 *   - index.json      search index over every set (one tuple per icon), plus
 *                     `extra`: per SVG set, renderable names the picker
 *                     does not offer (aliases, hidden icons)
 *   - <set>.json      SVG glyphs for each non-codicon set (aliases resolved)
 *   - NOTICE.txt      attribution for the shipped icon data (FR-041)
 *
 * Codicons ship as the font + CSS from @vscode/codicons, so they only get
 * index entries, no glyph file.
 *
 * Called from scripts/build-webview.js and scripts/build-playwright-harness.js.
 * Standalone: `node scripts/lib/iconAssets.js [outDir]` (default dist/icons).
 *
 * The constants below mirror src/shared/iconRef.ts (this file is plain Node
 * and cannot import TypeScript). src/__tests__/shared/iconAssets.test.ts
 * asserts they stay identical.
 */

const fs = require('fs');
const path = require('path');

const ICON_SET_IDS = ['codicon', 'ph', 'fa6-solid', 'fa6-regular', 'fa6-brands'];
const SVG_ICON_SET_IDS = ICON_SET_IDS.filter((s) => s !== 'codicon');
const ICON_SET_LABELS = {
  codicon: 'Codicons',
  ph: 'Phosphor',
  'fa6-solid': 'Font Awesome Solid',
  'fa6-regular': 'Font Awesome Regular',
  'fa6-brands': 'Font Awesome Brands',
};
const PHOSPHOR_WEIGHTS = ['regular', 'thin', 'light', 'bold', 'fill', 'duotone'];
const ICON_ASSET_DIR = 'icons';
const ICON_INDEX_FILE = 'index.json';
const NOTICE_FILE = 'NOTICE.txt';
const INDEX_VERSION = 1;

function iconSetFileName(set) {
  return `${set}.json`;
}

// ---------------------------------------------------------------------------
// Iconify JSON resolution
// ---------------------------------------------------------------------------

const DEFAULT_ICONIFY_SIZE = 16;
const DIMENSION_KEYS = ['left', 'top', 'width', 'height'];

/**
 * Walks an icon/alias chain from `name` to its root icon.
 * Returns the chain (alias first, icon last) or null for a missing parent or
 * a cycle.
 */
function iconChain(collection, name) {
  const icons = collection.icons || {};
  const aliases = collection.aliases || {};
  const chain = [];
  const seen = new Set();
  let current = name;
  for (;;) {
    if (seen.has(current)) return null;
    seen.add(current);
    if (Object.prototype.hasOwnProperty.call(icons, current)) {
      chain.push(icons[current]);
      return chain;
    }
    const alias = Object.prototype.hasOwnProperty.call(aliases, current) ? aliases[current] : undefined;
    if (!alias || typeof alias.parent !== 'string') return null;
    chain.push(alias);
    current = alias.parent;
  }
}

function fmt(n) {
  return String(Math.round(n * 1000) / 1000);
}

/**
 * Bakes rotate/hFlip/vFlip and a non-zero viewBox origin into the body so the
 * glyph renders with a plain `0 0 width height` viewBox. Mirrors
 * @iconify/utils iconToSVG().
 */
function bakeTransforms(props) {
  const box = { left: props.left, top: props.top, width: props.width, height: props.height };
  const transforms = [];
  let rotation = props.rotate;
  if (props.hFlip) {
    if (props.vFlip) {
      rotation += 2;
    } else {
      transforms.push(`translate(${fmt(box.width + box.left)} ${fmt(0 - box.top)})`, 'scale(-1 1)');
      box.top = 0;
      box.left = 0;
    }
  } else if (props.vFlip) {
    transforms.push(`translate(${fmt(0 - box.left)} ${fmt(box.height + box.top)})`, 'scale(1 -1)');
    box.top = 0;
    box.left = 0;
  }
  rotation = ((rotation % 4) + 4) % 4;
  if (rotation === 1) {
    const c = box.height / 2 + box.top;
    transforms.unshift(`rotate(90 ${fmt(c)} ${fmt(c)})`);
  } else if (rotation === 2) {
    transforms.unshift(`rotate(180 ${fmt(box.width / 2 + box.left)} ${fmt(box.height / 2 + box.top)})`);
  } else if (rotation === 3) {
    const c = box.width / 2 + box.left;
    transforms.unshift(`rotate(-90 ${fmt(c)} ${fmt(c)})`);
  }
  if (rotation % 2 === 1) {
    [box.left, box.top] = [box.top, box.left];
    [box.width, box.height] = [box.height, box.width];
  }
  let body = props.body;
  if (transforms.length) body = `<g transform="${transforms.join(' ')}">${body}</g>`;
  if (box.left !== 0 || box.top !== 0) {
    body = `<g transform="translate(${fmt(-box.left)} ${fmt(-box.top)})">${body}</g>`;
  }
  return { body, width: box.width, height: box.height };
}

/**
 * Resolves an icon or alias of an Iconify collection to `{ body, width,
 * height }` with every transform baked in, or null if it cannot be resolved.
 */
function resolveIconifyIcon(collection, name) {
  const chain = iconChain(collection, name);
  if (!chain) return null;
  const root = chain[chain.length - 1];
  if (typeof root.body !== 'string') return null;
  const props = {
    body: root.body,
    left: collection.left ?? 0,
    top: collection.top ?? 0,
    width: collection.width ?? DEFAULT_ICONIFY_SIZE,
    height: collection.height ?? DEFAULT_ICONIFY_SIZE,
    rotate: 0,
    hFlip: false,
    vFlip: false,
  };
  // Apply from the root icon down to the requested alias: dimensions of the
  // nearer node win, transforms accumulate.
  for (let i = chain.length - 1; i >= 0; i--) {
    const node = chain[i];
    for (const k of DIMENSION_KEYS) {
      if (typeof node[k] === 'number') props[k] = node[k];
    }
    if (typeof node.rotate === 'number') props.rotate += node.rotate;
    if (node.hFlip) props.hFlip = !props.hFlip;
    if (node.vFlip) props.vFlip = !props.vFlip;
  }
  return bakeTransforms(props);
}

/**
 * Glyph file for one set: every resolvable icon, hidden (deprecated) icon and
 * alias, so previously stored ids keep rendering. width/height are only
 * written when they differ from the set default.
 */
function buildGlyphSet(collection) {
  const width = collection.width ?? DEFAULT_ICONIFY_SIZE;
  const height = collection.height ?? DEFAULT_ICONIFY_SIZE;
  const names = [
    ...Object.keys(collection.icons || {}),
    ...Object.keys(collection.aliases || {}),
  ].sort();
  const icons = {};
  for (const name of names) {
    const resolved = resolveIconifyIcon(collection, name);
    if (!resolved) continue;
    const glyph = { body: resolved.body };
    if (resolved.width !== width) glyph.width = resolved.width;
    if (resolved.height !== height) glyph.height = resolved.height;
    icons[name] = glyph;
  }
  return { width, height, icons };
}

/**
 * Names offered in the picker/index: real icons that are not hidden. Aliases
 * and hidden icons are legacy names for icons that are already listed.
 */
function listedIconNames(collection) {
  const icons = collection.icons || {};
  return Object.keys(icons)
    .filter((n) => !icons[n].hidden && typeof icons[n].body === 'string')
    .sort();
}

// ---------------------------------------------------------------------------
// Phosphor weights
// ---------------------------------------------------------------------------

const NON_REGULAR_WEIGHTS = PHOSPHOR_WEIGHTS.filter((w) => w !== 'regular');

function phosphorWeight(name) {
  for (const w of NON_REGULAR_WEIGHTS) {
    if (name.endsWith(`-${w}`)) return { base: name.slice(0, -(w.length + 1)), weight: w };
  }
  return { base: name, weight: 'regular' };
}

/**
 * Groups Phosphor icon names into base names with a bitmask of the weights
 * that exist (bit i = PHOSPHOR_WEIGHTS[i]). A name is a weight variant only
 * if its base exists and it has no weight variants of its own, so a regular
 * icon whose name ends in a weight word stays a base.
 */
function groupPhosphorWeights(names) {
  const all = new Set(names);
  const isVariant = (n) => {
    const { base, weight } = phosphorWeight(n);
    return weight !== 'regular' && all.has(base) && !NON_REGULAR_WEIGHTS.some((w) => all.has(`${n}-${w}`));
  };
  const masks = new Map();
  for (const n of all) {
    if (!isVariant(n)) masks.set(n, (masks.get(n) || 0) | 1);
  }
  for (const n of all) {
    if (!isVariant(n)) continue;
    const { base, weight } = phosphorWeight(n);
    masks.set(base, masks.get(base) | (1 << PHOSPHOR_WEIGHTS.indexOf(weight)));
  }
  return new Map([...masks.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

// ---------------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------------

const STOPWORDS = new Set([
  'a', 'an', 'and', 'or', 'the', 'for', 'of', 'to', 'in', 'on', 'with', 'by',
  'at', 'is', 'it', 'as', 'from', 'this', 'that', 'be', 'into', 'icon', 'icons',
]);
const EDGE_PUNCT = /^[.,;:!?()"'[\]{}]+|[.,;:!?()"'[\]{}]+$/g;

/**
 * Folds tag arrays and free text into one space-joined, lowercase, de-duped
 * word list. Drops stopwords, empty tokens and status markers like `*new*`.
 */
function foldTags(...sources) {
  const out = [];
  const seen = new Set();
  for (const src of sources) {
    if (src === undefined || src === null) continue;
    const text = Array.isArray(src) ? src.join(' ') : String(src);
    for (const raw of text.toLowerCase().split(/\s+/)) {
      const word = raw.replace(EDGE_PUNCT, '');
      if (!word || /^\*.*\*$/.test(word) || STOPWORDS.has(word) || seen.has(word)) continue;
      seen.add(word);
      out.push(word);
    }
  }
  return out.join(' ');
}

function category(value) {
  return typeof value === 'string' ? value.toLowerCase() : '';
}

// ---------------------------------------------------------------------------
// Index entries per set
// ---------------------------------------------------------------------------

/** Non-icon classes in codicon.css that must never be offered as icons. */
const CODICON_NON_ICONS = new Set(['spin']);

/** Icon names from the `.codicon-NAME:before` rules of codicon.css. */
function parseCodiconNames(css) {
  const names = new Set();
  for (const m of css.matchAll(/^\.codicon-([a-z0-9-]+):before\s*\{/gm)) {
    const name = m[1];
    if (name.startsWith('modifier-') || CODICON_NON_ICONS.has(name)) continue;
    names.add(name);
  }
  return [...names].sort();
}

function buildCodiconEntries(css, metadata) {
  return parseCodiconNames(css).map((name) => {
    const meta = (metadata && metadata[name]) || {};
    return ['codicon', name, foldTags(meta.tags, meta.description), category(meta.category), 0];
  });
}

function buildPhosphorEntries(collection, coreIcons) {
  const core = new Map((coreIcons || []).map((i) => [i.name, i]));
  const groups = groupPhosphorWeights(listedIconNames(collection));
  const entries = [];
  for (const [base, mask] of groups) {
    const meta = core.get(base) || {};
    const cats = meta.categories || [];
    entries.push(['ph', base, foldTags(meta.tags, cats), category(cats[0]), mask]);
  }
  return entries;
}

function buildFontAwesomeEntries(set, collection, metadata) {
  const catsByIcon = new Map();
  for (const [cat, names] of Object.entries((metadata && metadata.categories) || {})) {
    for (const n of names) {
      if (!catsByIcon.has(n)) catsByIcon.set(n, []);
      catsByIcon.get(n).push(cat);
    }
  }
  return listedIconNames(collection).map((name) => {
    const cats = catsByIcon.get(name) || [];
    return [set, name, foldTags(cats), category(cats[0]), 0];
  });
}

// ---------------------------------------------------------------------------
// Renderable-but-not-pickable names
// ---------------------------------------------------------------------------

/**
 * Glyph names of one set that no index entry covers: Iconify aliases and
 * hidden (deprecated) icons. They render, so stored ids keep working, but the
 * picker does not offer them. Written to index.json `extra` so the markdown
 * linter treats them as known. A Phosphor entry covers its base name plus
 * one name per weight bit.
 */
function extraIconNames(glyphSet, entries) {
  const listed = new Set();
  for (const [set, name, , , mask] of entries) {
    if (set !== 'ph') {
      listed.add(name);
      continue;
    }
    PHOSPHOR_WEIGHTS.forEach((w, bit) => {
      if (mask & (1 << bit)) listed.add(w === 'regular' ? name : `${name}-${w}`);
    });
  }
  return Object.keys(glyphSet.icons)
    .filter((n) => !listed.has(n))
    .sort();
}

// ---------------------------------------------------------------------------
// Package I/O
// ---------------------------------------------------------------------------

const ROOT = path.join(__dirname, '..', '..');

/**
 * Root directory of an installed package. Resolved by walking node_modules
 * rather than require.resolve(): package `exports` maps hide files such as
 * LICENSE, and Jest's moduleNameMapper rewrites `.css` requests.
 */
function pkgDir(name) {
  let dir = ROOT;
  for (;;) {
    const candidate = path.join(dir, 'node_modules', name);
    if (fs.existsSync(path.join(candidate, 'package.json'))) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error(`Icon assets: package ${name} is not installed`);
    dir = parent;
  }
}

function pkgFile(name, file) {
  return path.join(pkgDir(name), file);
}

function readJson(name, file) {
  return JSON.parse(fs.readFileSync(pkgFile(name, file), 'utf8'));
}

function pkgVersion(name) {
  return readJson(name, 'package.json').version;
}

const ICONIFY_PACKAGE = {
  ph: '@iconify-json/ph',
  'fa6-solid': '@iconify-json/fa6-solid',
  'fa6-regular': '@iconify-json/fa6-regular',
  'fa6-brands': '@iconify-json/fa6-brands',
};

/** Builds the index and glyph sets in memory from the pinned packages. */
function buildIconAssets() {
  const codiconCss = fs.readFileSync(pkgFile('@vscode/codicons', 'dist/codicon.css'), 'utf8');
  const codiconMeta = readJson('@vscode/codicons', 'dist/metadata.json');
  const phosphorCore = require(require.resolve('@phosphor-icons/core', { paths: [ROOT] })).icons;

  const sets = {};
  const entriesBySet = { codicon: buildCodiconEntries(codiconCss, codiconMeta) };
  for (const set of SVG_ICON_SET_IDS) {
    const collection = readJson(ICONIFY_PACKAGE[set], 'icons.json');
    sets[set] = buildGlyphSet(collection);
    if (set === 'ph') {
      entriesBySet[set] = buildPhosphorEntries(collection, phosphorCore);
    } else {
      const metaPath = pkgFile(ICONIFY_PACKAGE[set], 'metadata.json');
      const metadata = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, 'utf8')) : {};
      entriesBySet[set] = buildFontAwesomeEntries(set, collection, metadata);
    }
  }

  const index = {
    version: INDEX_VERSION,
    sets: ICON_SET_IDS.map((id) => ({
      id,
      label: ICON_SET_LABELS[id],
      count: entriesBySet[id].length,
      categories: [...new Set(entriesBySet[id].map((e) => e[3]).filter(Boolean))].sort(),
    })),
    icons: ICON_SET_IDS.flatMap((id) => entriesBySet[id]),
    // Additive to contract C2: per SVG set, names that render but are not
    // offered in the picker (aliases, hidden icons). Readers that only know
    // `icons` ignore it.
    extra: Object.fromEntries(
      SVG_ICON_SET_IDS.map((id) => [id, extraIconNames(sets[id], entriesBySet[id])]),
    ),
  };
  return { index, sets };
}

function buildNotice() {
  const phosphorLicense = fs.readFileSync(pkgFile('@phosphor-icons/core', 'LICENSE'), 'utf8').trim();
  return [
    'Third-party icon notices for Flow',
    '=============================================',
    '',
    'The files in this directory are generated at build time from the icon',
    'packages below. Icons are used unmodified except for format conversion.',
    '',
    `Codicons (@vscode/codicons ${pkgVersion('@vscode/codicons')})`,
    '  Copyright (c) Microsoft Corporation.',
    '  Icons: CC BY 4.0 - https://creativecommons.org/licenses/by/4.0/',
    '  Code: MIT. Source: https://github.com/microsoft/vscode-codicons',
    '',
    `Phosphor Icons (@iconify-json/ph ${pkgVersion('@iconify-json/ph')}, @phosphor-icons/core ${pkgVersion('@phosphor-icons/core')})`,
    '  MIT License. Source: https://github.com/phosphor-icons/core',
    '',
    `Font Awesome Free 6 (@iconify-json/fa6-solid ${pkgVersion('@iconify-json/fa6-solid')}, fa6-regular ${pkgVersion('@iconify-json/fa6-regular')}, fa6-brands ${pkgVersion('@iconify-json/fa6-brands')})`,
    '  Copyright (c) Fonticons, Inc.',
    '  Icons: CC BY 4.0 - https://fontawesome.com/license/free',
    '  Brand icons are trademarks of their respective owners.',
    '',
    'Iconify JSON packaging: https://github.com/iconify/icon-sets',
    '',
    '---------------------------------------------------------------------',
    'Phosphor Icons license text',
    '---------------------------------------------------------------------',
    phosphorLicense,
    '',
  ].join('\n');
}

/** Writes index.json, one glyph file per SVG set and NOTICE.txt to outDir. */
function writeIconAssets(outDir) {
  const { index, sets } = buildIconAssets();
  fs.mkdirSync(outDir, { recursive: true });
  const files = [];
  const write = (name, text) => {
    fs.writeFileSync(path.join(outDir, name), text);
    files.push(name);
  };
  write(ICON_INDEX_FILE, JSON.stringify(index));
  for (const set of SVG_ICON_SET_IDS) write(iconSetFileName(set), JSON.stringify(sets[set]));
  write(NOTICE_FILE, buildNotice());
  return { files };
}

module.exports = {
  ICON_SET_IDS,
  SVG_ICON_SET_IDS,
  ICON_SET_LABELS,
  PHOSPHOR_WEIGHTS,
  ICON_ASSET_DIR,
  ICON_INDEX_FILE,
  NOTICE_FILE,
  iconSetFileName,
  resolveIconifyIcon,
  buildGlyphSet,
  listedIconNames,
  groupPhosphorWeights,
  parseCodiconNames,
  foldTags,
  buildCodiconEntries,
  buildPhosphorEntries,
  buildFontAwesomeEntries,
  extraIconNames,
  buildIconAssets,
  writeIconAssets,
};

if (require.main === module) {
  const outDir = process.argv[2] || path.join(ROOT, 'dist', ICON_ASSET_DIR);
  const { files } = writeIconAssets(outDir);
  console.log(`✓ Icon assets → ${path.relative(ROOT, outDir)} (${files.join(', ')})`);
}
