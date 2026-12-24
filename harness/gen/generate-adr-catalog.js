#!/usr/bin/env node

// Regenerates the ADR index in docs/adr/README.md and docs/adr/adr-catalog.tsv
// from each ADR's YAML front matter.
//
//   npm run generate:adr-catalog            write
//   npm run generate:adr-catalog -- --check exit 1 if stale or invalid, write nothing

"use strict";

const fs = require("fs");
const path = require("path");
const { CATALOG_FILE, collectAdrs, renderCatalogTsv, updateReadme } = require("../lib/adrCatalog");

const ROOT = path.join(__dirname, "..", "..");
const README = path.join(ROOT, "docs/adr/README.md");
const CATALOG = path.join(ROOT, CATALOG_FILE);
const CHECK = process.argv.includes("--check");

function main() {
  let entries;
  let readme;
  try {
    entries = collectAdrs(ROOT);
    readme = updateReadme(fs.readFileSync(README, "utf8"), entries);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  const catalog = renderCatalogTsv(entries);
  const readmeNow = fs.readFileSync(README, "utf8");
  const catalogNow = fs.existsSync(CATALOG) ? fs.readFileSync(CATALOG, "utf8") : "";

  if (CHECK) {
    const stale = [];
    if (readme !== readmeNow) stale.push("docs/adr/README.md");
    if (catalog !== catalogNow) stale.push(CATALOG_FILE);
    if (stale.length) {
      console.error(`ADR index/catalog stale: ${stale.join(", ")}. Run npm run generate:adr-catalog.`);
      process.exit(1);
    }
    console.log(`ADR index and catalog up to date (${entries.length} ADRs)`);
    return;
  }

  if (readme !== readmeNow) fs.writeFileSync(README, readme);
  fs.mkdirSync(path.dirname(CATALOG), { recursive: true });
  if (catalog !== catalogNow) fs.writeFileSync(CATALOG, catalog);
  console.log(`ADR index and catalog written (${entries.length} ADRs)`);
}

main();
