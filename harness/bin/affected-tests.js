#!/usr/bin/env node
/**
 * Lists Jest suites and Playwright/E2E specs affected by the branch diff.
 *
 *   node harness/bin/affected-tests.js [--json] [--base origin/develop]
 *
 * Default base is origin/develop (three-dot diff against HEAD). Unmapped or
 * uncertain changes fall back to the full suite for the affected runner.
 */
"use strict";

const { git } = require("../lib/worktreeCleanup");
const { selectAffected, normalize } = require("../lib/affectedTests");

function parseArgs(argv) {
  const out = { json: false, base: "origin/develop" };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--json") out.json = true;
    else if (arg === "--base") {
      const value = argv[++i];
      if (!value || value.startsWith("--")) {
        throw new Error("--base needs a git ref");
      }
      out.base = value;
    } else if (arg.startsWith("--base="))
      out.base = arg.slice("--base=".length);
    else throw new Error(`unknown option: ${arg}`);
  }
  if (!out.base) throw new Error("--base needs a git ref");
  return out;
}

function readChangedFiles(root, base) {
  return git(root, ["diff", "--name-only", `${base}...HEAD`])
    .split(/\r?\n/)
    .map(normalize)
    .filter(Boolean);
}

function format(result) {
  const lines = [`Changed files: ${result.changedFiles.length}`];
  for (const [label, group] of [
    ["Jest suites", result.jest],
    ["Playwright specs", result.playwright],
    ["E2E specs", result.e2e],
  ]) {
    const key = group === result.jest ? "suites" : "specs";
    const suffix = group.full
      ? ` (full suite${group.reasons.length ? `: ${group.reasons.join("; ")}` : ""})`
      : "";
    lines.push(`${label} (${group[key].length})${suffix}:`);
    for (const file of group[key]) lines.push(`  ${file}`);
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
  try {
    const root = git(process.cwd(), ["rev-parse", "--show-toplevel"]);
    const result = {
      base: opts.base,
      ...selectAffected({ root, files: readChangedFiles(root, opts.base) }),
    };
    if (opts.json) console.log(JSON.stringify(result, null, 2));
    else console.log(format(result));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

module.exports = { parseArgs, readChangedFiles, format };

if (require.main === module) main();
