#!/usr/bin/env node
/**
 * ADR scaffold (docs/adr/README.md).
 *
 *   node harness/bin/adr-new.js <name> [--title <title>] [--id <NNNN>] [--today YYYY-MM-DD]
 *
 * Creates docs/adr/<next-free-id>-<slug>.md with valid front matter and the
 * template sections, then refreshes the generated index and TSV catalog.
 */
"use strict";

const path = require("path");
const { createAdr } = require("../lib/adrCatalog");

function rootDir() {
  return process.env.ADR_NEW_ROOT
    ? path.resolve(process.env.ADR_NEW_ROOT)
    : path.resolve(__dirname, "../..");
}

function main(argv = process.argv.slice(2)) {
  const positional = [];
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--title" || arg === "--id" || arg === "--today") {
      const value = argv[++i];
      if (value === undefined || value === "" || value.startsWith("--")) {
        console.error(`adr:new: ${arg} needs a value`);
        return 1;
      }
      opts[arg.slice(2)] = value;
    } else if (arg.startsWith("--")) {
      console.error(`adr:new: unknown option ${arg}`);
      return 1;
    } else positional.push(arg);
  }
  try {
    const result = createAdr(rootDir(), { ...opts, name: positional.join(" ") });
    console.log(`adr:new: created ${result.file}`);
    console.log("Next: fill Rule, Enforcement and Why; set status to active when adopted.");
    return 0;
  } catch (error) {
    console.error(`adr:new: ${error.message}`);
    return 1;
  }
}

if (require.main === module) process.exit(main());

module.exports = { main };
