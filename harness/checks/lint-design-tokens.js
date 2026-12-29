#!/usr/bin/env node
/**
 * harness/checks/lint-design-tokens.js
 *
 * Audits webview CSS (and the design-relevant parts of webview TS) for
 * design-system violations. Run via `npm run lint:css`; part of `lint:all`
 * and the pre-commit hook. Every rule is an error. Rules that still have
 * pre-existing violations read a shrink-only baseline from
 * harness/checks/baselines/design-tokens-baseline.json: a file may keep at most its baselined
 * count, and a baseline entry that is higher than the real count fails as
 * stale, so the baseline only ever shrinks.
 *
 * Rules (id: what fails)
 * ──────────────────────
 *  hex-color          hex colour literal in CSS outside the token layers
 *  literal-color      rgb()/hsl() or a named colour in CSS outside the token layers   (baseline)
 *  literal-shadow     box-/text-shadow that is not none or var(--token)s only           (baseline)
 *  literal-radius     border-radius with a length other than 0 or a %                    (baseline)
 *  literal-spacing    margin/padding/gap with a px length (use var(--space-*)/var(--flow-space-*)) (baseline)
 *  literal-font-size  font-size in px/rem/pt (em and % are relative and allowed)         (baseline)
 *  z-index            raw z-index ≥ 100 (global layers use var(--z-*))
 *  literal-z-index    raw z-index other than -1, 0, 1 or auto                            (baseline)
 *  vscode-chrome-var  --vscode-button-*, --vscode-charts-* outside graph-panel/
 *  root-alias         var()-valued custom property on a bare `:root {}`
 *  bem                BEM `__` element or `--` modifier class selector
 *  file-size          CSS file over 500 lines (split per feature, spec 086)
 *  unlayered          style rule outside an @layer block (shared/layers.css)
 *  layer-entry        bundle entry or Tailwind entry that does not import the
 *                     layer order (shared/layers.css) before any other CSS
 *                     (CSS-free lazy entries are listed, with a reason, in
 *                     baselines/layer-entry-exempt.json)
 *  important          !important without a `!important: <reason>` comment on the
 *                     line, or more than IMPORTANT_ALLOWLIST allows for the file
 *  transition-all     `transition: all` / `transition-property: all`
 *  duplicate-class    a class whose base rule (`.name` or `.name:state`) is in
 *                     more than one file
 *  undefined-var      var(--name) that no webview CSS/TS defines
 *  retired-token      a legacy token alias retired in UX review Phase 7
 *  ts-literal-color   hex / rgb() / hsl() literal in webview or host-template TS   (baseline)
 *
 * Exempt: *.generated.css (Tailwind output); the token layers (shared/tokens.css,
 * shared/tokens/, shared/themes/, shared/layers.css) for the literal-value rules.
 *
 * Environment (tests): LINT_CSS_ROOT points the lint at a fixture tree;
 * LINT_CSS_RULES=a,b runs only those rules. LINT_CSS_DEADCODE=1 adds the
 * advisory dead-CSS report (never fails).
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = process.env.LINT_CSS_ROOT ? path.resolve(process.env.LINT_CSS_ROOT) : path.join(__dirname, '..', '..');
const WEBVIEW_DIR = path.join(ROOT, 'src', 'webview');
const HOST_TEMPLATE_DIR = path.join(ROOT, 'src', 'editor');
const BASELINE_PATH = path.join(ROOT, 'harness', 'checks', 'baselines', 'design-tokens-baseline.json');
const LAYER_ENTRY_EXEMPT_PATH = path.join(ROOT, 'harness', 'checks', 'baselines', 'layer-entry-exempt.json');
const ONLY = process.env.LINT_CSS_RULES ? new Set(process.env.LINT_CSS_RULES.split(',')) : null;
const enabled = (rule) => !ONLY || ONLY.has(rule);

// ── Config ────────────────────────────────────────────────────────────────

const CSS_LINE_CEILING = 500;

/** Token layers: raw values live here by design. Paths relative to src/webview. */
const TOKEN_FILES = new Set(['shared/tokens.css', 'shared/layers.css']);
const TOKEN_DIRS = ['shared/tokens/', 'shared/themes/'];

/**
 * !important allow-list: file (relative to src/webview) → the most
 * !important declarations it may hold. Each one also needs a
 * `!important: <reason>` comment on its line. Only overrides of styles we
 * cannot layer belong here: inline style attributes (bpmn-js SVG, Shiki,
 * prosemirror-tables, blockHandle.ts) and TipTap's runtime base CSS.
 */
const IMPORTANT_ALLOWLIST = {
  'bpmn-panel/bpmn-dark.css': 5,        // bpmn-js inline SVG styles
  'dmn-panel/dmn-dark.css': 5,          // dmn-js inline SVG presentation attributes
  'aiExplainPanel.css': 2,              // Shiki inline token colours
  'shared/ui/block-menu.css': 2,        // blockHandle.ts inline visibility
  'extensions/codeBlock.css': 2,        // TipTap runtime `.ProseMirror pre`
  'extensions/images.css': 1,           // TipTap unlayered `.ProseMirror-gapcursor:after`
  'extensions/tables.css': 1,           // prosemirror-tables inline table width
  'extensions/panels.css': 1,           // prosemirror-tables inline table width
};

/** Legacy aliases retired in UX review Phase 7 → their replacement. */
const RETIRED_TOKENS = {
  'surface-app': 'color-bg', 'surface-sidebar': 'color-bg-sidebar', 'surface-card': 'color-bg-raised',
  'surface-elevated': 'color-bg-elevated', 'surface-popover': 'color-bg-raised', 'surface-overlay': 'color-bg-scrim',
  'surface-input': 'color-bg-input', 'surface-button': 'color-bg-button', 'surface-controls': 'color-bg-controls',
  'surface-subtle': 'color-bg-subtle', 'surface-hover': 'color-hover', 'surface-toolbar': 'color-bg-elevated',
  'surface-inset': 'color-bg-sidebar', 'surface-editor': 'editor-bg', 'surface-error-subtle': 'color-danger-subtle',
  'surface-panel': 'color-bg-raised', 'surface-dialog': 'color-bg-elevated',
  'text-primary': 'color-fg', 'text-secondary': 'color-fg-muted', 'text-muted': 'color-fg-subtle',
  'text-placeholder': 'color-fg-placeholder', 'text-disabled': 'color-fg-disabled', 'text-inverse': 'color-fg-inverse',
  'text-link': 'color-fg-link', 'text-on-accent': 'color-fg-on-accent', 'text-tertiary': 'color-fg-subtle',
  'text-heading': 'color-fg',
  'border-default': 'color-border', 'border-strong': 'color-border-strong', 'border-focus': 'color-focus',
  'border-error': 'color-border-danger', 'border-subtle': 'color-border-subtle', 'border-muted': 'color-border-subtle',
  'border-input': 'color-border',
  'accent-blue': 'color-accent', 'accent-blue-hover': 'color-accent-hover', 'accent-blue-subtle': 'color-accent-subtle',
  'accent-blue-bg': 'color-accent-subtle', 'accent-red': 'color-danger', 'accent-red-subtle': 'color-danger-subtle',
  'accent-green': 'color-success', 'accent-yellow': 'color-warning', 'accent-color': 'color-accent',
  'state-hover': 'color-hover', 'state-selected': 'color-selected', 'state-active': 'color-active',
  'state-pressed': 'color-pressed', 'state-drag-over': 'color-drag-over', 'state-hover-subtle': 'color-hover',
  'state-selected-strong': 'color-selected', 'state-focus-ring': 'color-focus', 'state-disabled': 'color-bg-subtle',
  'error-foreground': 'color-danger', 'color-primary': 'color-accent', 'color-primary-bg': 'color-accent-subtle',
  'color-error': 'color-danger', 'color-error-bg': 'color-danger-subtle', 'color-success-bg': 'accent-green-light',
  'color-warning-bg': 'accent-yellow-light', 'content-spacing-list-item': 'list-item-spacing',
  'ui-font-xs': 'font-size-xs', 'ui-font-sm': 'font-size-sm', 'ui-font-base': 'font-size-base',
  'ui-radius-sm': 'r-sm', 'ui-radius-md': 'r-md', 'ui-radius-full': 'r-full',
  'ui-gap-xs': 'space-4', 'ui-gap-sm': 'space-6', 'ui-gap': 'space-8', 'ui-gap-md': 'space-12',
  'ui-shadow-sm': 'elev-1', 'ui-shadow-md': 'elev-2', 'ui-shadow-lg': 'elev-2', 'ui-shadow-xl': 'elev-3',
  'duration-fast': 'dur-fast', 'duration-base': 'dur-base', 'z-dropdown': 'z-menu', 'z-float-bar': 'z-floating',
};

const NAMED_COLORS = 'white|black|red|green|blue|yellow|orange|purple|pink|gray|grey|silver|navy|teal|maroon|olive|lime|aqua|fuchsia';
const COLOR_PROPS = /^(color|background|background-color|border(-(top|right|bottom|left))?(-color)?|outline(-color)?|fill|stroke|caret-color|accent-color|text-decoration(-color)?|column-rule(-color)?|box-shadow|text-shadow|scrollbar-color)$/;

// ── Reporting ─────────────────────────────────────────────────────────────

let errors = 0;
function err(rule, file, lineNo, msg) {
  const loc = `${path.relative(ROOT, file).split(path.sep).join('/')}${lineNo ? ':' + lineNo : ''}`;
  console.error(`  ✗  [${rule}] ${loc}  ${msg}`);
  errors++;
}

// ── File helpers ──────────────────────────────────────────────────────────

function walk(dir, test, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== '__tests__') walk(full, test, out);
    } else if (test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const rel = (file) => path.relative(WEBVIEW_DIR, file).split(path.sep).join('/');
const cssFiles = walk(WEBVIEW_DIR, (n) => n.endsWith('.css') && !n.endsWith('.generated.css'));
const tsFiles = walk(WEBVIEW_DIR, (n) => /\.tsx?$/.test(n) && !n.endsWith('.d.ts'));
const isTokenFile = (file) => TOKEN_FILES.has(rel(file)) || TOKEN_DIRS.some((d) => rel(file).startsWith(d));
const isTailwindEntry = (file) => file.endsWith('.tw.css');

const readCache = new Map();
function read(file) {
  if (!readCache.has(file)) readCache.set(file, fs.readFileSync(file, 'utf8'));
  return readCache.get(file);
}

/** Blank out CSS comments, keeping newlines so line numbers stay valid. */
function blankComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
}

/** Blank out JS/TS comments, keeping newlines. Strings are left intact. */
function blankTsComments(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') {
      while (i < n && src[i] !== '\n') { out += ' '; i++; }
    } else if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end < 0 ? n : end + 2;
      out += src.slice(i, stop).replace(/[^\n]/g, ' ');
      i = stop;
    } else if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < n && src[j] !== c) { if (src[j] === '\\') j++; j++; }
      out += src.slice(i, j + 1);
      i = j + 1;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

const lineAt = (text, index) => text.slice(0, index).split('\n').length;

/**
 * Walk a stylesheet (comments already blanked). Calls onRule({prelude, body,
 * start, layered, atStack}) for every block, and onDecl({prop, value, index,
 * selector}) for every declaration inside a style rule.
 */
function parseCss(css, { onRule, onDecl } = {}) {
  const stack = []; // { prelude, start }
  let i = 0;
  let segStart = 0;
  const n = css.length;
  while (i < n) {
    const c = css[i];
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && css[j] !== c) { if (css[j] === '\\') j++; j++; }
      i = j + 1;
      continue;
    }
    if (c === '{') {
      const prelude = css.slice(segStart, i).trim();
      const preludeStart = segStart + (css.slice(segStart, i).length - css.slice(segStart, i).trimStart().length);
      const atStack = stack.map((s) => s.prelude);
      if (onRule) onRule({ prelude, start: preludeStart, atStack });
      stack.push({ prelude, start: preludeStart, bodyStart: i + 1 });
      segStart = i + 1;
    } else if (c === '}') {
      flushDecl(segStart, i);
      stack.pop();
      segStart = i + 1;
    } else if (c === ';') {
      flushDecl(segStart, i);
      segStart = i + 1;
    }
    i++;
  }
  function flushDecl(from, to) {
    if (!onDecl || !stack.length) return;
    const owner = stack[stack.length - 1].prelude;
    if (owner.startsWith('@') && !/^@(font-face|page)/.test(owner)) return; // statements inside at-rules
    const text = css.slice(from, to);
    const m = /^\s*([-\w]+)\s*:([\s\S]*)$/.exec(text);
    if (!m) return;
    const index = from + text.indexOf(m[1]);
    onDecl({ prop: m[1].toLowerCase(), value: m[2].trim(), index, selector: owner });
  }
}

// ── Baseline ──────────────────────────────────────────────────────────────

const baseline = fs.existsSync(BASELINE_PATH) ? JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8')) : {};
const counted = {}; // rule -> file(rel to ROOT) -> [{line,msg}]

function count(rule, file, lineNo, msg) {
  const key = path.relative(ROOT, file).split(path.sep).join('/');
  ((counted[rule] ||= {})[key] ||= []).push({ lineNo, msg });
}

function checkBaselines() {
  const rules = new Set([...Object.keys(counted), ...Object.keys(baseline).filter((k) => k !== '//')]);
  for (const rule of rules) {
    if (!enabled(rule)) continue;
    const found = counted[rule] || {};
    const allowed = baseline[rule] || {};
    for (const [file, hits] of Object.entries(found)) {
      const limit = allowed[file] || 0;
      if (hits.length > limit) {
        const shown = limit === 0 ? hits : hits.slice(0, 3);
        for (const h of shown) err(rule, path.join(ROOT, file), h.lineNo, h.msg);
        if (limit > 0) {
          err(rule, path.join(ROOT, file), 0,
            `${hits.length} violation(s), baseline allows ${limit} — use tokens (harness/docs/DESIGN.md § 9); the baseline never grows`);
        }
      }
    }
    for (const [file, limit] of Object.entries(allowed)) {
      const n = (found[file] || []).length;
      if (n < limit) {
        err(rule, path.join(ROOT, file), 0,
          `stale baseline: ${rule} allows ${limit} but only ${n} remain — lower it to ${n} in harness/checks/baselines/design-tokens-baseline.json (the baseline only shrinks)`);
      }
    }
  }
}

// ── CSS rules ─────────────────────────────────────────────────────────────

const HEX_VALUE = /(?:^|[\s,(:])(#[0-9a-fA-F]{3,8})\b/;
const RGB_HSL = /\b(rgba?|hsla?)\(([^)]*)\)/g;
const NAMED = new RegExp(`(^|[\\s,(])(${NAMED_COLORS})(?=$|[\\s,)!;])`, 'i');
const LENGTH = /(?<![\w-])-?\d*\.?\d+(px|rem|pt)\b/;
const SPACING_PX = /(?<![\w.-])-?\d*\.?\d+px\b/;
const BEM_ELEMENT_RE = /\.[a-zA-Z0-9][a-zA-Z0-9-]*__[a-zA-Z0-9_-]+/g;
const BEM_MODIFIER_RE = /\.[a-zA-Z][a-zA-Z0-9-]*--[a-zA-Z0-9-]+/g;
const VSCODE_BANNED = /var\(--vscode-(?:button|buttonPrimary|charts)/;
const TOP_LEVEL_OK = /^@(import|layer\s+[\w-]+(\s*,\s*[\w-]+)*\s*;?$|font-face|keyframes|-webkit-keyframes|property|charset|theme|source|custom-variant|utility|plugin|config)/;

/** Base definitions (`.name` alone or with pseudo-classes) per class, for duplicate-class. */
const classHomes = new Map(); // class -> Map(file -> line)
const definedProps = new Set();
const usedProps = new Map(); // name -> first location

for (const file of cssFiles) {
  const raw = read(file);
  const css = blankComments(raw);
  const r = rel(file);
  const token = isTokenFile(file);
  const lines = raw.split('\n');
  // Any custom property declaration defines the name, including Tailwind
  // @theme blocks (Tailwind emits the theme variables a stylesheet uses).
  for (const m of css.matchAll(/(--[\w-]+)\s*:/g)) definedProps.add(m[1]);

  if (enabled('file-size') && lines.length > CSS_LINE_CEILING) {
    err('file-size', file, 0, `${lines.length} lines (> ${CSS_LINE_CEILING}) — split per feature, one component per file (spec 086)`);
  }

  // Line-based rules
  const cssLines = css.split('\n');
  cssLines.forEach((line, idx) => {
    const lineNo = idx + 1;
    if (enabled('hex-color') && !token) {
      const m = HEX_VALUE.exec(line);
      if (m) err('hex-color', file, lineNo, `hex colour ${m[1]} — define it in a token layer and use var(--token)`);
    }
    if (enabled('vscode-chrome-var') && !r.startsWith('graph-panel/') && VSCODE_BANNED.test(line)) {
      err('vscode-chrome-var', file, lineNo, 'banned VS Code variable — use --color-* / --btn-* tokens');
    }
    if (enabled('bem')) {
      for (const sel of new Set(line.match(BEM_ELEMENT_RE) || [])) {
        err('bem', file, lineNo, `BEM "__" selector ${sel} — use flat hyphenation (harness/docs/DESIGN.md § 9)`);
      }
      for (const sel of new Set(line.match(BEM_MODIFIER_RE) || [])) {
        err('bem', file, lineNo, `BEM "--" modifier selector ${sel} — use flat hyphenation (harness/docs/DESIGN.md § 9)`);
      }
    }
    if (line.includes('!important') && enabled('important')) {
      if (!/\/\*\s*!important:\s*\S/.test(lines[idx])) {
        err('important', file, lineNo, '!important without a `/* !important: <reason> */` comment — the cascade layers (shared/layers.css) should make it unnecessary');
      }
    }
  });

  if (enabled('important')) {
    const n = (css.match(/!important/g) || []).length;
    const limit = IMPORTANT_ALLOWLIST[r] || 0;
    if (n > limit) {
      err('important', file, 0, `${n} !important declaration(s), allow-list permits ${limit} — only overrides of inline styles or runtime-injected third-party CSS may use it (IMPORTANT_ALLOWLIST)`);
    } else if (n < limit) {
      err('important', file, 0, `stale allow-list: ${r} permits ${limit} !important but has ${n} — lower IMPORTANT_ALLOWLIST in harness/checks/lint-design-tokens.js`);
    }
  }

  // Root-only var() aliases (theme stuck on <html>), outside tokens.css itself
  if (enabled('root-alias') && r !== 'shared/tokens.css') {
    const ROOT_ONLY_BLOCK_RE = /(^|[}\s])(:root)\s*\{([^{}]*)\}/g;
    let b;
    while ((b = ROOT_ONLY_BLOCK_RE.exec(css)) !== null) {
      for (const d of b[3].matchAll(/(--[a-zA-Z][\w-]*)\s*:\s*([^;]+);/g)) {
        if (!d[2].includes('var(--')) continue;
        err('root-alias', file, lineAt(css, b.index + b[0].indexOf(d[0])),
          `"${d[1]}" is declared on a bare ":root" with a var() value — use ":root,\\nbody { … }" (harness/docs/DESIGN.md § 9)`);
      }
    }
  }

  // Block-structure rules
  parseCss(css, {
    onRule: ({ prelude, start, atStack }) => {
      const lineNo = lineAt(css, start);
      const inLayer = atStack.some((p) => /^@layer\b/.test(p));
      const isAt = prelude.startsWith('@');
      if (enabled('unlayered') && !inLayer && atStack.length === 0 && !TOP_LEVEL_OK.test(prelude) && !/^@layer\b/.test(prelude)) {
        err('unlayered', file, lineNo, `"${prelude.slice(0, 60)}" is outside an @layer — wrap the file in one of the layers in shared/layers.css`);
      }
      if (!isAt && !atStack.some((p) => /^@(keyframes|-webkit-keyframes|font-face)/.test(p))) {
        for (const sel of prelude.split(/,(?![^(]*\))/)) {
          const m = /^\.([a-zA-Z_][\w-]*)((?::[\w-]+(?:\([^)]*\))?)*)$/.exec(sel.trim());
          if (m) {
            if (!classHomes.has(m[1])) classHomes.set(m[1], new Map());
            const homes = classHomes.get(m[1]);
            if (!homes.has(file)) homes.set(file, lineNo);
          }
        }
      }
    },
    onDecl: ({ prop, value, index, selector }) => {
      const lineNo = lineAt(css, index);
      if (prop.startsWith('--')) definedProps.add(prop);
      for (const m of value.matchAll(/var\(\s*(--[\w-]+)/g)) {
        if (!usedProps.has(m[1])) usedProps.set(m[1], [file, lineNo]);
      }
      if (enabled('retired-token')) checkRetired(file, lineNo, `${prop}: ${value}`);
      if (enabled('transition-all') && /^transition(-property)?$/.test(prop) && /(^|[\s,])all(\s|,|$)/.test(value)) {
        err('transition-all', file, lineNo, '`transition: all` — list the properties that animate (DESIGN.md motion scale)');
      }
      if (token || prop.startsWith('--')) return;
      const v = value.replace(/\s*!important\s*$/, '');
      if (COLOR_PROPS.test(prop)) {
        for (const m of v.matchAll(RGB_HSL)) {
          if (!m[2].includes('var(')) count('literal-color', file, lineNo, `${prop}: literal ${m[1]}() colour — use a colour token or color-mix() of tokens`);
        }
        const nm = NAMED.exec(v);
        if (nm) count('literal-color', file, lineNo, `${prop}: named colour "${nm[2]}" — use a colour token`);
      }
      if ((prop === 'box-shadow' || prop === 'text-shadow') && !/^(none|inherit|initial|unset)$/.test(v)) {
        const tokensOnly = v.split(/,(?![^(]*\))/).every((part) => /^var\(--[\w-]+\)$/.test(part.trim()));
        if (!tokensOnly) count('literal-shadow', file, lineNo, `${prop}: literal shadow — use var(--elev-1..3) (DESIGN.md elevation)`);
      }
      if (/^border(-(top|bottom)-(left|right)|-(start|end)-(start|end))?-radius$/.test(prop)) {
        const stripped = v.replace(/var\([^)]*\)/g, '');
        if (LENGTH.test(stripped) || /\d+(\.\d+)?em\b/.test(stripped)) {
          count('literal-radius', file, lineNo, `${prop}: ${v} — use var(--r-sm|md|lg|full)`);
        }
      }
      if (/^(margin|padding)(-[a-z]+)*$|^(row-|column-)?gap$/.test(prop)) {
        const stripped = v.replace(/var\([^)]*\)/g, '');
        if (SPACING_PX.test(stripped)) count('literal-spacing', file, lineNo, `${prop}: ${v} — use var(--space-*) or var(--flow-space-*) (px is for the token layers only)`);
      }
      if (prop === 'font-size' || prop === 'font') {
        const stripped = v.replace(/var\([^)]*\)/g, '');
        if (LENGTH.test(stripped)) count('literal-font-size', file, lineNo, `${prop}: ${v} — use var(--font-size-*) (em/% are fine for relative sizes)`);
      }
      if (prop === 'z-index' && /^-?\d+$/.test(v)) {
        const z = parseInt(v, 10);
        if (z >= 100) {
          if (enabled('z-index')) err('z-index', file, lineNo, `raw z-index ${z} — use a var(--z-*) token (tokens/scales.css)`);
        } else if (![-1, 0, 1].includes(z)) {
          count('literal-z-index', file, lineNo, `raw z-index ${z} — use a var(--z-*) token or restructure the stacking context`);
        }
      }
      void selector;
    },
  });
}

function checkRetired(file, lineNo, text) {
  const re = /(?<![\w-])--([a-z][\w-]*)(?![\w-])/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (Object.prototype.hasOwnProperty.call(RETIRED_TOKENS, m[1])) {
      err('retired-token', file, lineNo, `--${m[1]} was retired in UX review Phase 7 — use --${RETIRED_TOKENS[m[1]]}`);
    }
  }
}

// ── duplicate-class ───────────────────────────────────────────────────────

if (enabled('duplicate-class')) {
  for (const [name, homes] of classHomes) {
    if (homes.size < 2) continue;
    const where = [...homes].map(([f, l]) => `${path.relative(ROOT, f)}:${l}`).join(', ');
    const [first] = homes;
    err('duplicate-class', first[0], first[1], `.${name} has a base rule in ${homes.size} files (${where}) — keep one component per file; style it elsewhere only in context (.parent .${name})`);
  }
}

// ── TS: vscode vars in components, retired tokens, var() usage, literal colours ──

const COMPONENT_ROOTS = ['components/', 'features/', 'chrome/'];
const TS_HEX = /(?<![\w&#])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g;
const TS_RGB = /\b(?:rgba?|hsla?)\(\s*\d/g;
const tsForColours = [...tsFiles, ...walk(HOST_TEMPLATE_DIR, (n) => /\.tsx?$/.test(n) && !n.endsWith('.d.ts'))];

for (const file of tsFiles) {
  const src = blankTsComments(read(file));
  const r = rel(file);
  const lines = src.split('\n');
  lines.forEach((line, idx) => {
    if (enabled('vscode-chrome-var') && COMPONENT_ROOTS.some((d) => r.startsWith(d)) && VSCODE_BANNED.test(line)) {
      err('vscode-chrome-var', file, idx + 1, 'banned VS Code variable in a component — use design tokens');
    }
    if (enabled('retired-token')) checkRetired(file, idx + 1, line);
  });
  for (const m of src.matchAll(/(--[\w-]+)\s*:/g)) definedProps.add(m[1]);
  for (const m of src.matchAll(/setProperty\(\s*["'`](--[\w-]+)/g)) definedProps.add(m[1]);
  for (const m of src.matchAll(/var\(\s*(--[\w-]+)/g)) {
    if (!usedProps.has(m[1])) usedProps.set(m[1], [file, lineAt(src, m.index)]);
  }
}

for (const file of tsForColours) {
  const src = blankTsComments(read(file));
  for (const re of [TS_HEX, TS_RGB]) {
    for (const m of src.matchAll(re)) {
      count('ts-literal-color', file, lineAt(src, m.index), `literal colour ${m[0]} in TS — use var(--token) or read a token with getComputedStyle`);
    }
  }
}

// ── undefined-var ─────────────────────────────────────────────────────────

if (enabled('undefined-var')) {
  for (const [name, [file, lineNo]] of usedProps) {
    if (name.endsWith('-')) continue; // template prefix such as var(--accent-${x})
    if (name.startsWith('--vscode-') || name.startsWith('--tw-')) continue;
    if (definedProps.has(name)) continue;
    err('undefined-var', file, lineNo, `var(${name}) is not defined by any webview CSS or TS — define it in a token layer (V-08)`);
  }
}

// ── layer-entry ───────────────────────────────────────────────────────────

/** Does this CSS file declare the layer order before anything else? */
function startsWithLayerOrder(cssFile, seen = new Set()) {
  if (!fs.existsSync(cssFile) || seen.has(cssFile)) return false;
  seen.add(cssFile);
  if (rel(cssFile) === 'shared/layers.css') return true;
  const css = blankComments(read(cssFile)).trim();
  const m = /^@import\s+(?:url\()?["']([^"']+)["']/.exec(css);
  if (!m) return false;
  if (!m[1].startsWith('.')) return false;
  return startsWithLayerOrder(path.resolve(path.dirname(cssFile), m[1]), seen);
}

if (enabled('layer-entry')) {
  const buildScript = path.join(ROOT, 'scripts', 'build-webview.js');
  const entries = fs.existsSync(buildScript)
    ? [...read(buildScript).matchAll(/\{\s*in:\s*'([^']+)'/g)].map((m) => path.join(ROOT, m[1]))
    : [];
  // CSS-free lazy entries (reason required) that emit no stylesheet of their
  // own, so there is no cascade order to declare; shrink-only like a baseline.
  const exempt = fs.existsSync(LAYER_ENTRY_EXEMPT_PATH)
    ? JSON.parse(read(LAYER_ENTRY_EXEMPT_PATH))
    : {};
  const entryKey = (entry) => path.relative(ROOT, entry).split(path.sep).join('/');
  const entryKeys = new Set(entries.map(entryKey));
  for (const [key, reason] of Object.entries(exempt)) {
    if (!entryKeys.has(key)) {
      err('layer-entry', path.join(ROOT, key), 0,
        `stale CSS-free entry exemption (${reason}) — remove it from harness/checks/baselines/layer-entry-exempt.json`);
    }
  }
  for (const entry of entries) {
    if (!fs.existsSync(entry)) continue;
    const src = blankTsComments(read(entry));
    if (entryKey(entry) in exempt) {
      const cssImport = /\bimport\s+(?:[^"';]*\bfrom\s+)?["']([^"']+\.css)["']/.exec(src);
      if (cssImport) {
        err('layer-entry', entry, lineAt(src, cssImport.index),
          `${entryKey(entry)} is exempt as CSS-free but imports ${cssImport[1]} — remove the exemption and import shared/layers.css first`);
      }
      continue;
    }
    const first = /^\s*import\s+(?:[^"';]+\s+from\s+)?["']([^"']+)["']/m.exec(src);
    const ok = first && first[1].endsWith('.css') && first[1].startsWith('.') &&
      startsWithLayerOrder(path.resolve(path.dirname(entry), first[1]));
    if (!ok) {
      err('layer-entry', entry, first ? lineAt(src, first.index) : 0,
        'the first import must be a stylesheet that starts with @import of shared/layers.css (or layers.css itself), so the cascade layer order is declared before any other @layer in the bundle');
    }
  }
  for (const file of cssFiles.filter(isTailwindEntry)) {
    if (!startsWithLayerOrder(file)) {
      err('layer-entry', file, 1, 'a Tailwind entry must @import "…/shared/layers.css" first, before @import "tailwindcss"');
    }
  }
}

if (process.env.LINT_CSS_PRINT_COUNTS === '1') {
  // Current per-file counts of the baselined rules, in baseline format.
  const out = {};
  for (const [rule, files] of Object.entries(counted)) {
    out[rule] = Object.fromEntries(Object.entries(files).sort().map(([f, hits]) => [f, hits.length]));
  }
  console.log(JSON.stringify(out, null, 2));
  process.exit(0);
}

checkBaselines();

// ── Advisory dead-CSS report (opt-in, never fails) ────────────────────────

if (process.env.LINT_CSS_DEADCODE === '1') {
  const referenced = tsFiles.map(read).join('\n');
  const dead = [...classHomes.keys()].filter((name) => !new RegExp(`[\\s"'\`.]${name}[\\s"'\`:.]`).test(referenced));
  console.warn(`\n  ⚠  dead-CSS advisory: ${dead.length} base class rule(s) not found in webview .ts/.tsx (dynamic class names give false positives):`);
  for (const name of dead.slice(0, 60)) console.warn(`       .${name}`);
}

// ── Result ────────────────────────────────────────────────────────────────

console.log('');
if (errors === 0) {
  console.log('  ✓  Design token audit passed');
} else {
  console.error(`\n  ${errors} violation(s) found — fix before committing`);
  console.error('  See harness/docs/DESIGN.md § 9 (Enforced rules) and shared/layers.css.\n');
  process.exit(1);
}
