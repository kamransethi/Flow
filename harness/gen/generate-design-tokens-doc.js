#!/usr/bin/env node
/**
 * harness/gen/generate-design-tokens-doc.js
 *
 * Writes harness/docs/DESIGN-TOKENS.md, the design-token reference tables,
 * from the token source files (src/webview/shared/layers.css, tokens/,
 * themes/). The whole file is generated, so the tables cannot drift from the
 * code (UX review V-27). harness/docs/DESIGN.md holds the usage rules and
 * links here.
 *
 *   npm run generate:design-tokens            rewrite the file
 *   npm run generate:design-tokens -- --check fail if it is stale (lint:all)
 *
 * A token's note is its trailing comment, or the comment line above its group.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const SHARED = path.join(ROOT, 'src', 'webview', 'shared');
const DOC = path.join(ROOT, 'harness', 'docs', 'DESIGN-TOKENS.md');
const BEGIN = '<!-- BEGIN GENERATED: design-tokens (npm run generate:design-tokens; do not edit by hand) -->';
const END = '<!-- END GENERATED: design-tokens -->';

const SECTIONS = [
  { file: 'tokens/primitives.css', ramps: true, title: 'Primitives', intro: 'Raw palette ramps. Components never use these; the themes map them onto `--color-*`.' },
  { themes: ['themes/flow-light.css', 'themes/flow-dark.css'], title: 'Semantic colours (Flow light / Flow dark)', intro: 'Use these in components. Light is the default (`:root, [data-theme="light"]`), dark is `[data-theme="dark"]`.' },
  { file: 'tokens/scales.css', title: 'Scales', intro: 'Type, space, control heights, icon sizes, radii, motion, elevation and the z-index ladder.' },
  { file: 'tokens/semantic.css', title: 'Theme-independent constants', intro: 'Values that do not change with the theme.' },
  { file: 'tokens/components.css', title: 'Component tokens', intro: 'Starting values for the shared components (`shared/ui/`). They reference semantic tokens and scales only.' },
  { file: 'themes/code.css', title: 'Code colours', intro: 'Code block and syntax colours, light and dark.' },
  { file: 'themes/graph.css', title: 'Graph (always dark)', intro: 'The knowledge graph canvas; never flips with the Flow theme.' },
];

function stripLayerWrapper(css) {
  return css.replace(/^\s*@layer\s+[\w-]+\s*\{([\s\S]*)\}\s*$/m, '$1');
}

/** Parse `selector { --name: value; /* note *\/ }` blocks into declarations. */
function parse(file) {
  const raw = fs.readFileSync(path.join(SHARED, file), 'utf8');
  const css = raw.replace(/^\/\*[\s\S]*?\*\/\s*/, ''); // file header comment
  const body = /@layer\s+[\w-]+\s*\{/.test(css) ? stripLayerWrapper(css) : css;
  const decls = [];
  const blockRe = /([^{}]+)\{([^{}]*)\}/g;
  let b;
  while ((b = blockRe.exec(body)) !== null) {
    const selector = b[1].replace(/\/\*[\s\S]*?\*\//g, '').trim().replace(/\s+/g, ' ');
    let group = '';
    for (const line of b[2].split('\n')) {
      const t = line.trim();
      if (!t) { continue; }
      const c = /^\/\*\s*(.*?)\s*\*\/$/.exec(t);
      if (c) { group = c[1].replace(/^-+\s*|\s*-+$/g, ''); continue; }
      const d = /^(--[\w-]+)\s*:\s*([^;]+);\s*(?:\/\*\s*(.*?)\s*\*\/)?/.exec(t);
      if (d) decls.push({ selector, name: d[1], value: d[2].trim().replace(/\s+/g, ' '), note: d[3] || group });
    }
  }
  return decls;
}

/** The note, shown only where it differs from the row above. */
const groupCell = (decls, i) => (i > 0 && decls[i - 1].note === decls[i].note ? '' : esc(decls[i].note));

/** Primitives as one row per ramp: `step value` pairs. */
function rampSection(s) {
  const decls = parse(s.file);
  const ramps = new Map();
  for (const d of decls) {
    const m = /^--([a-z]+)-(\d+)$/.exec(d.name);
    const key = m ? m[1] : d.name;
    if (!ramps.has(key)) ramps.set(key, []);
    ramps.get(key).push(m ? `${m[2]} ${code(d.value)}` : code(d.value));
  }
  const rows = [...ramps].map(([k, v]) => [code(`--${k}-*`), v.join(' · ')]);
  return [`### ${s.title}`, '', s.intro, '', `Source: \`src/webview/shared/${s.file}\`.`, '', table(['Ramp', 'Steps'], rows)].join('\n');
}

const esc = (s) => String(s).replace(/\|/g, '\\|');
const code = (s) => '`' + esc(s) + '`';

function table(headers, rows) {
  return [
    `| ${headers.join(' | ')} |`,
    `|${headers.map(() => '---').join('|')}|`,
    ...rows.map((r) => `| ${r.join(' | ')} |`),
  ].join('\n');
}

function layersSection() {
  const css = fs.readFileSync(path.join(SHARED, 'layers.css'), 'utf8');
  const order = /@layer\s+([\w\s,-]+);/.exec(css.replace(/\/\*[\s\S]*?\*\//g, ''))[1].split(',').map((s) => s.trim());
  const notes = {};
  const comment = (/\/\*([\s\S]*?)\*\//.exec(css) || ['', ''])[1];
  let current = null;
  for (const line of comment.split('\n')) {
    const m = /^\s+([a-z]+)\s{2,}(\S.*)$/.exec(line);
    if (m && order.includes(m[1])) {
      current = m[1];
      notes[current] = m[2].trim();
    } else if (current && /^\s{10,}\S/.test(line)) {
      notes[current] += ' ' + line.trim();
    } else {
      current = null;
    }
  }
  const rows = order.map((name, i) => [String(i + 1), code(name), esc(notes[name] || '')]);
  return [
    '### Cascade layers',
    '',
    'Declared once in `src/webview/shared/layers.css`, lowest priority first. Every source stylesheet puts its rules in one of these layers (`lint:css` rule `unlayered`), so a later layer wins whatever the selector specificity.',
    '',
    table(['#', 'Layer', 'Holds'], rows),
  ].join('\n');
}

function section(s) {
  if (s.ramps) return rampSection(s);
  const out = [`### ${s.title}`, '', s.intro, ''];
  if (s.themes) {
    const [light, dark] = s.themes.map(parse);
    const darkMap = new Map(dark.map((d) => [d.name, d.value]));
    const rows = light.map((d, i) => [code(d.name), code(d.value), darkMap.has(d.name) ? code(darkMap.get(d.name)) : '(same)', groupCell(light, i)]);
    out.push(`Sources: \`src/webview/shared/${s.themes[0]}\`, \`src/webview/shared/${s.themes[1]}\`.`, '');
    out.push(table(['Token', 'Light', 'Dark', 'Group'], rows));
    return out.join('\n');
  }
  const decls = parse(s.file);
  const scoped = new Set(decls.map((d) => d.selector)).size > 1;
  const rows = decls.map((d, i) => {
    const scope = /data-theme="dark"\]$/.test(d.selector) && !/light/.test(d.selector) ? 'dark' : '';
    return scoped ? [code(d.name), code(d.value), scope, groupCell(decls, i)] : [code(d.name), code(d.value), groupCell(decls, i)];
  });
  out.push(`Source: \`src/webview/shared/${s.file}\`.`, '');
  out.push(table(scoped ? ['Token', 'Value', 'Theme', 'Note'] : ['Token', 'Value', 'Note'], rows));
  return out.join('\n');
}

const HEADER = [
  '# Design tokens — Flow',
  '',
  '> **Generated reference; never edit by hand and never pre-load.** Look up a',
  '> token here when you need its value. Which token to use, and why, is in',
  '> [DESIGN.md](DESIGN.md) (§ 2 Colors to § 6 Shapes, § 9 Enforced rules).',
  '',
].join('\n');

function render() {
  return [
    HEADER,
    BEGIN,
    '',
    '## Token reference (generated)',
    '',
    'Generated from the token files by `npm run generate:design-tokens`; `npm run lint:all` fails when it is stale. Change a token in its file, then regenerate. Retired legacy aliases (`--surface-*`, `--text-*`, `--border-*`, `--accent-blue|red|green|yellow`, the `--state-*` colour states, `--ui-font-*`, `--ui-gap*`, `--ui-shadow-*`) fail `lint:css` (rule `retired-token`; the list is `RETIRED_TOKENS` in `harness/checks/lint-design-tokens.js`).',
    '',
    layersSection(),
    '',
    ...SECTIONS.map((s) => section(s) + '\n'),
    END,
  ].join('\n');
}

function main() {
  const check = process.argv.includes('--check');
  const doc = fs.existsSync(DOC) ? fs.readFileSync(DOC, 'utf8') : '';
  const next = render() + '\n';
  if (check) {
    if (next !== doc) {
      console.error(`✗ The token tables in ${path.relative(ROOT, DOC)} are out of date — run npm run generate:design-tokens`);
      process.exit(1);
    }
    console.log('✓ Design token tables are up to date');
    return;
  }
  if (next !== doc) fs.writeFileSync(DOC, next);
  console.log(`✓ Wrote the design token tables to ${path.relative(ROOT, DOC)}`);
}

main();
