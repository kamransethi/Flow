/**
 * harness/lib/adrCatalog.js
 *
 * Reads the ADR front matter in docs/adr, validates it, and renders the
 * generated README index block and TSV catalog.
 * Used by harness/gen/generate-adr-catalog.js, harness/bin/adr-new.js and tests.
 */

"use strict";

const fs = require("fs");
const path = require("path");

const ADR_DIRS = ["docs/adr"];
const STATUSES = ["proposed", "active", "superseded", "retired"];
const REQUIRED = ["id", "title", "status", "date"];
const LISTS = ["amends", "amendedBy", "related"];
const INDEX_BEGIN = "<!-- BEGIN GENERATED: adr-index -->";
const INDEX_END = "<!-- END GENERATED: adr-index -->";
const CATALOG_FILE = "docs/adr/adr-catalog.tsv";

function parseValue(raw, file, key) {
  const value = raw.trim();
  if (value.startsWith('"') || value.startsWith("[")) {
    try {
      return JSON.parse(value);
    } catch {
      throw new Error(`${file}: front matter "${key}" is not valid JSON`);
    }
  }
  return value;
}

/** Parse and validate one ADR's front matter; returns its metadata. */
function parseAdr(text, file) {
  const source = text.replace(/\r\n/g, "\n");
  if (!source.startsWith("---\n")) {
    throw new Error(`${file}: missing YAML front matter`);
  }
  const end = source.indexOf("\n---\n", 4);
  if (end === -1) throw new Error(`${file}: unterminated YAML front matter`);
  const meta = {};
  for (const line of source.slice(4, end).split("\n")) {
    if (!line.trim()) continue;
    const match = /^([A-Za-z][A-Za-z0-9]*):\s*(.*)$/.exec(line);
    if (!match) throw new Error(`${file}: bad front matter line "${line}"`);
    if (match[1] in meta) throw new Error(`${file}: duplicate key "${match[1]}"`);
    meta[match[1]] = parseValue(match[2], file, match[1]);
  }
  for (const key of Object.keys(meta)) {
    if (!REQUIRED.includes(key) && !LISTS.includes(key)) {
      throw new Error(`${file}: unknown front matter key "${key}"`);
    }
  }
  for (const key of REQUIRED) {
    if (typeof meta[key] !== "string" || !meta[key]) {
      throw new Error(`${file}: front matter "${key}" must be a non-empty string`);
    }
  }
  if (!/^\d{4}$/.test(meta.id)) throw new Error(`${file}: id must be four digits`);
  if (!STATUSES.includes(meta.status)) {
    throw new Error(`${file}: status must be one of ${STATUSES.join(", ")}`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.date)) {
    throw new Error(`${file}: date must be YYYY-MM-DD`);
  }
  for (const key of LISTS) {
    const list = meta[key] === undefined ? [] : meta[key];
    if (!Array.isArray(list) || !list.every((id) => typeof id === "string" && /^\d{4}$/.test(id))) {
      throw new Error(`${file}: front matter "${key}" must be an array of four-digit ids`);
    }
    meta[key] = list;
  }
  const body = source.slice(end + 5);
  const heading = body.split("\n").find((line) => line.trim()) || "";
  const expected = `# ADR ${meta.id} — ${meta.title}`;
  if (heading.trim() !== expected) {
    throw new Error(`${file}: heading must be "${expected}"`);
  }
  return meta;
}

/** All ADRs in docs/adr, validated and sorted by id. */
function collectAdrs(root) {
  const entries = [];
  const seen = new Map();
  for (const dir of ADR_DIRS) {
    const abs = path.join(root, dir);
    if (!fs.existsSync(abs)) continue;
    for (const name of fs.readdirSync(abs).sort()) {
      if (!name.endsWith(".md") || name === "README.md") continue;
      const file = `${dir}/${name}`;
      const meta = parseAdr(fs.readFileSync(path.join(abs, name), "utf8"), file);
      if (seen.has(meta.id)) {
        throw new Error(`duplicate ADR id ${meta.id}: ${seen.get(meta.id)} and ${file}`);
      }
      seen.set(meta.id, file);
      entries.push({ ...meta, file });
    }
  }
  entries.sort((a, b) => a.id.localeCompare(b.id));
  for (const entry of entries) {
    for (const target of [...entry.amends, ...entry.amendedBy, ...entry.related]) {
      if (!seen.has(target)) {
        throw new Error(`${entry.file}: references missing ADR ${target}`);
      }
    }
  }
  return entries;
}

function escapeCell(value) {
  return String(value).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function adrLink(entry) {
  return `[${entry.id}](${path.posix.relative("docs/adr", entry.file)})`;
}

/** Markdown table for docs/adr/README.md, ordered by id. */
function renderIndex(entries) {
  const rows = entries.map((entry) => {
    const status = [entry.status];
    if (entry.amends.length) status.push(`amends ${entry.amends.map((id) => adrLink(entries.find((e) => e.id === id))).join(", ")}`);
    if (entry.amendedBy.length) {
      status.push(`amended by ${entry.amendedBy.map((id) => adrLink(entries.find((e) => e.id === id))).join(", ")}`);
    }
    return `| ${adrLink(entry)} | ${escapeCell(entry.title)} | ${escapeCell(status.join(", "))} | ${entry.date} |`;
  });
  return ["| ID | Rule | Status | Date |", "| --- | --- | --- | --- |", ...rows].join("\n");
}

/** TSV catalog, one row per ADR, ready for rg or DuckDB. */
function renderCatalogTsv(entries) {
  const clean = (value) => String(value).replace(/[\t\r\n]+/g, " ");
  const header = ["id", "title", "status", "date", "path", "amends", "amendedBy", "related"];
  const rows = entries.map((entry) => [
    entry.id,
    entry.title,
    entry.status,
    entry.date,
    entry.file,
    entry.amends.join(","),
    entry.amendedBy.join(","),
    entry.related.join(","),
  ]);
  return [header, ...rows].map((row) => row.map(clean).join("\t")).join("\n") + "\n";
}

/** Replace the marked index block in the README text. */
function updateReadme(text, entries) {
  const start = text.indexOf(INDEX_BEGIN);
  const end = text.indexOf(INDEX_END);
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`docs/adr/README.md: missing ${INDEX_BEGIN} / ${INDEX_END} markers`);
  }
  return (
    text.slice(0, start + INDEX_BEGIN.length) +
    "\n" +
    renderIndex(entries) +
    "\n" +
    text.slice(end)
  );
}

/** Next free four-digit ADR id: one past the highest existing id. */
function nextAdrId(entries) {
  const highest = entries.reduce((max, entry) => Math.max(max, Number(entry.id)), 0);
  return String(highest + 1).padStart(4, "0");
}

function slugifyAdrName(name) {
  return String(name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function titleFromSlug(slug) {
  const words = slug.split("-").filter(Boolean);
  if (!words.length) return "";
  return [words[0].charAt(0).toUpperCase() + words[0].slice(1), ...words.slice(1)].join(" ");
}

/** Default title from the given name, keeping the caller's word casing. */
function titleFromName(name) {
  const words = String(name).split(/[\s_-]+/).filter(Boolean);
  if (!words.length) return titleFromSlug(slugifyAdrName(name));
  return words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}

/** Markdown body for a scaffolded ADR, valid under parseAdr. */
function adrScaffold({ id, title, date }) {
  return [
    "---",
    `id: "${id}"`,
    `title: ${JSON.stringify(title)}`,
    "status: proposed",
    `date: ${date}`,
    "---",
    "",
    `# ADR ${id} — ${title}`,
    "",
    "## Rule",
    "",
    "State the rule: what to do or not do, then a few bullets of current specifics.",
    "",
    "## Enforcement",
    "",
    "Review only.",
    "",
    "## Why",
    "",
    "Explain the reasoning.",
    "",
    "## Consequences (optional)",
    "",
    "Standing consequences only.",
    "",
    "## Alternatives rejected (optional, one-liners)",
    "",
    "List rejected alternatives, one line each.",
    "",
  ].join("\n");
}

/**
 * Scaffold docs/adr/<id>-<slug>.md from the next free id (or opts.id when
 * given), then refresh the generated index and TSV catalog.
 */
function createAdr(root, opts = {}) {
  const name = String(opts.name ?? "").trim();
  const slug = slugifyAdrName(name);
  if (!slug) throw new Error("adr:new needs a kebab-case name");
  const entries = collectAdrs(root);
  const takenIds = new Set(entries.map((entry) => entry.id));
  if (opts.id !== undefined) {
    if (!/^\d{4}$/.test(String(opts.id))) throw new Error("id must be four digits");
    if (takenIds.has(String(opts.id))) throw new Error(`ADR ${opts.id} already exists`);
  }
  const takenSlug = entries.find((entry) => path.posix.basename(entry.file).endsWith(`-${slug}.md`));
  if (takenSlug) throw new Error(`an ADR with slug "${slug}" already exists: ${takenSlug.file}`);
  const id = opts.id !== undefined ? String(opts.id) : nextAdrId(entries);
  const title = opts.title !== undefined ? String(opts.title).trim() : titleFromName(name);
  if (!title) throw new Error("title must not be empty");
  if (/[\r\n]/.test(title)) throw new Error("title must be a single line");
  const date = String(opts.today ?? new Date().toISOString().slice(0, 10));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("date must be YYYY-MM-DD");
  const file = `docs/adr/${id}-${slug}.md`;
  const abs = path.join(root, file);
  if (fs.existsSync(abs)) throw new Error(`${file} already exists`);
  const text = adrScaffold({ id, title, date });
  parseAdr(text, file);
  const readmePath = path.join(root, "docs/adr/README.md");
  if (!fs.existsSync(readmePath)) throw new Error("docs/adr/README.md not found");
  const readmeBefore = fs.readFileSync(readmePath, "utf8");
  updateReadme(readmeBefore, entries);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, text);
  const next = collectAdrs(root);
  fs.writeFileSync(readmePath, updateReadme(readmeBefore, next));
  const catalogPath = path.join(root, CATALOG_FILE);
  fs.mkdirSync(path.dirname(catalogPath), { recursive: true });
  fs.writeFileSync(catalogPath, renderCatalogTsv(next));
  return { id, title, file };
}

module.exports = {
  ADR_DIRS,
  CATALOG_FILE,
  INDEX_BEGIN,
  INDEX_END,
  parseAdr,
  collectAdrs,
  nextAdrId,
  slugifyAdrName,
  adrScaffold,
  createAdr,
  renderIndex,
  renderCatalogTsv,
  updateReadme,
};
