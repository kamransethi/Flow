#!/usr/bin/env node
/**
 * Risk tier and gate plan for the branch diff.
 *
 *   node harness/bin/risk-tier.js [--json] [--base origin/develop]
 *
 * Tiers: docs < test < source < user-visible. Mapping and per-tier plans live
 * in harness/config/validation.json ("riskTiers").
 */
"use strict";

const { git } = require("../lib/worktreeCleanup");
const { normalize } = require("../lib/affectedTests");
const { assessRisk } = require("../lib/riskTier");

function parseArgs(argv) {
  const out = { json: false, base: "origin/develop" };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--json") out.json = true;
    else if (arg === "--base") out.base = argv[++i];
    else if (arg.startsWith("--base=")) out.base = arg.slice("--base=".length);
    else throw new Error(`unknown option: ${arg}`);
  }
  if (!out.base) throw new Error("--base needs a git ref");
  return out;
}

function readChangedFiles(root, base) {
  try {
    return git(root, ["diff", "--name-only", `${base}...HEAD`])
      .split(/\r?\n/)
      .map(normalize)
      .filter(Boolean);
  } catch {
    return [];
  }
}

function format(result) {
  const lines = [
    `Risk tier: ${result.tier}`,
    `Gate plan: ${result.plan.join(", ")}`,
  ];
  if (result.files.length === 0) lines.push("Changed files: none");
  else {
    lines.push("Changed files:");
    for (const entry of result.files) {
      lines.push(`  ${entry.path} (${entry.tier})`);
    }
  }
  return lines.join("\n");
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
  let root;
  try {
    root = git(process.cwd(), ["rev-parse", "--show-toplevel"]);
  } catch (err) {
    console.error(`Not inside a git checkout: ${err.message}`);
    process.exit(1);
  }
  const result = {
    base: opts.base,
    ...assessRisk(readChangedFiles(root, opts.base)),
  };
  if (opts.json) console.log(JSON.stringify(result, null, 2));
  else console.log(format(result));
}

module.exports = { parseArgs, readChangedFiles, format };

if (require.main === module) main();
