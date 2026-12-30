#!/usr/bin/env node
/**
 * Sync a clean, idle checkout to origin/develop and warm dependencies.
 *
 *   node harness/bin/prewarm.js [--base origin/develop]
 *
 * Refuses a dirty tree, an active lifecycle queue, a feature branch, or a
 * non-fast-forwardable HEAD. Runs `npm ci` only when the package-lock hash
 * changed since the last successful prewarm (or node_modules is missing).
 */
"use strict";

const { git } = require("../lib/worktreeCleanup");
const { prewarm } = require("../lib/prewarm");

async function main() {
  const argv = process.argv.slice(2);
  let base = "origin/develop";
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--base") {
      if (!argv[i + 1] || argv[i + 1].startsWith("--")) {
        console.error("--base needs a git ref");
        process.exit(2);
      }
      base = argv[++i];
    } else if (argv[i].startsWith("--base="))
      base = argv[i].slice("--base=".length);
    else {
      console.error(`unknown option: ${argv[i]}`);
      process.exit(2);
    }
  }
  let root;
  try {
    root = git(process.cwd(), ["rev-parse", "--show-toplevel"]);
  } catch (err) {
    console.error(`Not inside a git checkout: ${err.message}`);
    process.exit(1);
  }
  try {
    const result = await prewarm(root, { base });
    if (!result.ok) {
      console.error(
        `prewarm: ${result.refused ? "refused" : "failed"}: ${result.reason}`,
      );
      for (const file of result.dirty || []) console.error(`  ${file}`);
      process.exitCode = 1;
      return;
    }
    console.log(
      `prewarm: ${result.action} ${result.from.slice(0, 12)} -> ${result.head.slice(0, 12)}; ` +
        `dependencies ${result.installed ? "installed" : "up to date"}.`,
    );
  } catch (err) {
    console.error(
      `prewarm: failed: ${err instanceof Error ? err.message : String(err)}`,
    );
    process.exitCode = 1;
  }
}

module.exports = { main };

if (require.main === module) main();
