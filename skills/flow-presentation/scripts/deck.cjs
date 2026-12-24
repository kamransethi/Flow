#!/usr/bin/env node
'use strict';
// flow-presentation deck tool. Node 18+, no dependencies.
//
//   node deck.cjs list                          every pattern: id, family, use
//   node deck.cjs show <id> [<id> ...]          one pattern's markup, to read or adapt
//   node deck.cjs new <deck.html> <id> [...]    start a deck: library style and script,
//        [--title "Deck title"] [--force]       the chosen patterns in this order
//   node deck.cjs add <deck.html> <id> [...]    append patterns after the deck's last slide
//   node deck.cjs check <deck.html>             the deck contract; exit 1 on any problem
//
// `new` copies the library's example text on purpose, so the deck has the
// right structure; `check` then lists every piece of library text still in it.

const fs = require('fs');
const path = require('path');

const LIBRARY_FILE = path.join(__dirname, '..', 'assets', 'pattern-library.html');
const PATTERN_RE = /<!-- PATTERN ([a-z0-9-]+) \| ([^|]+?) \| ([\s\S]*?) -->\s*(<section\b[\s\S]*?<\/section>)/g;
const LIBRARY_NOTE_RE = /<!--\s*Pattern library[\s\S]*?-->\n?/;
const MIN_TEXT = 20;
const EXAMPLE_NAME_RE = /\bBeacon\b/;

function parseLibrary(html) {
  const patterns = [];
  let first = -1;
  let last = -1;
  for (const m of html.matchAll(PATTERN_RE)) {
    if (first < 0) first = m.index;
    last = m.index + m[0].length;
    patterns.push({ id: m[1], family: m[2].trim(), use: m[3].trim(), html: m[4] });
  }
  if (!patterns.length) throw new Error('No <!-- PATTERN id | family | use --> slides in the library');
  return { head: html.slice(0, first), tail: html.slice(last), patterns };
}

function loadLibrary(file = LIBRARY_FILE) {
  return parseLibrary(fs.readFileSync(file, 'utf8'));
}

function findPatterns(library, ids) {
  const byId = new Map(library.patterns.map((p) => [p.id, p]));
  const unknown = ids.filter((id) => !byId.has(id));
  if (unknown.length) {
    throw new Error(`Unknown pattern ${unknown.join(', ')}. Known: ${[...byId.keys()].join(', ')}`);
  }
  return ids.map((id) => byId.get(id));
}

function escapeText(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** A new deck: the library's head and script with the chosen slides, numbered. */
function assemble(library, ids, title = 'Untitled deck') {
  const slides = findPatterns(library, ids).map((p, k) => {
    const n = k + 1;
    const html = p.html.replace(/<span class="pg">\d+<\/span>/, `<span class="pg">${n}</span>`);
    return `<!-- ${n} ${p.id} -->\n${html}\n`;
  });
  const head = library.head
    .replace(LIBRARY_NOTE_RE, '')
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeText(title)}</title>`);
  return `${head}${slides.join('\n')}${library.tail}`;
}

/** Appends patterns after a deck's last slide, numbered after the slides it has. */
function append(library, deckHtml, ids) {
  const end = deckHtml.lastIndexOf('</section>');
  if (end < 0) throw new Error('The deck has no <section> to add after');
  const at = end + '</section>'.length;
  const count = slidesOf(deckHtml).length;
  const slides = findPatterns(library, ids).map((p, k) => {
    const n = count + k + 1;
    const html = p.html.replace(/<span class="pg">\d+<\/span>/, `<span class="pg">${n}</span>`);
    return `\n\n<!-- ${n} ${p.id} -->\n${html}`;
  });
  return `${deckHtml.slice(0, at)}${slides.join('')}${deckHtml.slice(at)}`;
}

function decode(s) {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function stripNonText(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '');
}

/** Visible text runs of a fragment, whitespace collapsed. */
function textRuns(html) {
  return stripNonText(html)
    .split(/<[^>]*>/)
    .map((t) => decode(t).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function slidesOf(html) {
  return [...stripNonText(html).matchAll(/<section\b([^>]*)>([\s\S]*?)<\/section>/g)].map((m) => ({
    attrs: m[1],
    inner: m[2],
    pattern: (/data-pattern="([^"]+)"/.exec(m[1]) || [])[1],
  }));
}

/** Problems with a deck, one string each; empty when it meets the contract. */
function check(html, library = loadLibrary()) {
  const problems = [];
  const slides = slidesOf(html);
  if (!slides.length) return ['No <section class="slide"> found'];
  if (!/<title>\s*\S[\s\S]*?<\/title>/.test(html)) problems.push('Document: <title> is missing or empty');

  const libraryText = new Set();
  for (const p of library.patterns) {
    for (const t of textRuns(p.html)) if (t.length >= MIN_TEXT) libraryText.add(t);
  }

  slides.forEach((s, k) => {
    const n = k + 1;
    const at = `Slide ${n}`;
    if (!/class="slide\b/.test(s.attrs)) problems.push(`${at}: <section> without class "slide"`);
    const h1s = s.inner.match(/<h1[\s>]/g) || [];
    if (h1s.length !== 1) problems.push(`${at}: has ${h1s.length} <h1>, needs exactly one`);
    const firstHeading = /<h([1-6])[\s>]/.exec(s.inner);
    if (firstHeading && firstHeading[1] !== '1') problems.push(`${at}: <h${firstHeading[1]}> comes before the <h1>`);
    if (/<section\b/.test(s.inner)) problems.push(`${at}: nested <section>`);
    if (/class="ph[\s"]/.test(s.inner)) problems.push(`${at}: .ph placeholder left; use a real screen, a diagram or another pattern`);
    if (/<canvas\b/i.test(s.inner)) problems.push(`${at}: <canvas> text is invisible to the Flow outline`);
    const pg = /<span class="pg">([^<]*)<\/span>/.exec(s.inner);
    if (pg && pg[1].trim() !== String(n)) problems.push(`${at}: footer page number is "${pg[1].trim()}"`);
    const left = textRuns(s.inner).filter((t) => libraryText.has(t) || EXAMPLE_NAME_RE.test(t));
    for (const t of left.slice(0, 3)) problems.push(`${at}: library text left: "${t.length > 70 ? `${t.slice(0, 67)}...` : t}"`);
    if (left.length > 3) problems.push(`${at}: ${left.length - 3} more library text runs left`);
    const prev = slides[k - 1];
    if (prev && s.pattern && prev.pattern === s.pattern) problems.push(`${at}: same pattern as slide ${n - 1} (${s.pattern}); vary neighbouring slides`);
  });

  if (/\son[a-z]+\s*=/i.test(html)) problems.push('Inline event handler (on...=); use addEventListener in the deck script');
  if (/(?:src|href)\s*=\s*["']?\s*(?:https?:)?\/\//i.test(html.replace(/<a\b[^>]*>/gi, ''))) problems.push('Remote URL in src or href; images, fonts and scripts must be local or data: URIs');
  if (/url\(\s*["']?\s*(?:https?:)?\/\//i.test(html) || /@import\b/i.test(html)) problems.push('Remote URL in CSS (url() or @import)');

  const body = (/<body\b[^>]*>([\s\S]*)<\/body>/i.exec(stripNonText(html)) || [])[1] || '';
  const outside = textRuns(body.replace(/<section\b[\s\S]*?<\/section>/g, ''));
  if (outside.length) problems.push(`Text outside the slides: "${outside[0]}"`);
  return problems;
}

function main(argv) {
  const [cmd, ...rest] = argv;
  const flags = {};
  const args = [];
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--force') flags.force = true;
    else if (rest[i] === '--title') flags.title = rest[++i];
    else args.push(rest[i]);
  }
  const library = loadLibrary();
  if (cmd === 'list') {
    let family = '';
    for (const p of library.patterns) {
      if (p.family !== family) console.log(`\n${(family = p.family)}`);
      console.log(`  ${p.id.padEnd(18)} ${p.use}`);
    }
    return 0;
  }
  if (cmd === 'show' && args.length) {
    for (const p of findPatterns(library, args)) console.log(`<!-- PATTERN ${p.id} | ${p.family} | ${p.use} -->\n${p.html}\n`);
    return 0;
  }
  if (cmd === 'new' && args.length >= 2) {
    const [out, ...ids] = args;
    if (fs.existsSync(out) && !flags.force) throw new Error(`${out} exists; pass --force to replace it`);
    fs.writeFileSync(out, assemble(library, ids, flags.title));
    console.log(`Wrote ${out} with ${ids.length} slides. Replace every piece of text, then run: deck.cjs check ${out}`);
    return 0;
  }
  if (cmd === 'add' && args.length >= 2) {
    const [deck, ...ids] = args;
    fs.writeFileSync(deck, append(library, fs.readFileSync(deck, 'utf8'), ids));
    console.log(`Added ${ids.length} slides to ${deck}. Replace their text, then run: deck.cjs check ${deck}`);
    return 0;
  }
  if (cmd === 'check' && args.length === 1) {
    const problems = check(fs.readFileSync(args[0], 'utf8'), library);
    console.log(problems.length ? problems.join('\n') : 'OK');
    return problems.length ? 1 : 0;
  }
  console.error('Usage: deck.cjs list | show <id>... | new <deck.html> <id>... [--title "..."] [--force] | add <deck.html> <id>... | check <deck.html>');
  return 2;
}

if (require.main === module) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 2;
  }
}

module.exports = { parseLibrary, loadLibrary, assemble, append, check, textRuns, LIBRARY_FILE };
