#!/usr/bin/env node
/**
 * harness/checks/lint-acceptance.js
 *
 * Every frame/menu checklist in a spec's acceptance/ folder (except README.md)
 * must use the required table columns, allowed statuses, unique frame/menu
 * names, and no `complete` row may lack:
 *   - a runnable test/check command, valid against package.json / test paths;
 *   - an existing committed PNG/JPG/WebP screenshot;
 *   - matching verification evidence in <name>.evidence.json (check string,
 *     screenshot SHA-256 and exit 0), written by `npm run acceptance:verify`.
 *
 * Run:  node harness/checks/lint-acceptance.js        (npm run lint:acceptance, part of lint:all)
 * Env:  LINT_ACCEPTANCE_ROOT  scan a different root (tests)
 */

"use strict";

const path = require("path");
const { lintAcceptance } = require("../lib/acceptance");

function main() {
  const root = process.env.LINT_ACCEPTANCE_ROOT
    ? path.resolve(process.env.LINT_ACCEPTANCE_ROOT)
    : path.join(__dirname, "..", "..");
  const files = process.argv.slice(2).filter((arg) => !arg.startsWith("-"));
  const result = lintAcceptance(root, files.length > 0 ? files : undefined);
  if (result.problems.length > 0) {
    for (const problem of result.problems) {
      console.error(`lint:acceptance  ${problem}`);
    }
    console.error(
      `\n${result.problems.length} acceptance checklist problem(s). See harness/docs/ACCEPTANCE.md § The rule.`,
    );
    process.exit(1);
  }
  console.log(
    `lint:acceptance  OK (${result.checked} checklists, ${result.complete} complete items)`,
  );
}

if (require.main === module) main();

module.exports = { lintAcceptance };
