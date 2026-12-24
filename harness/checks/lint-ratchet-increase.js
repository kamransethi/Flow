#!/usr/bin/env node
/**
 * harness/checks/lint-ratchet-increase.js
 *
 * Fails when `harness/checks/baselines/architecture-baseline.json` or the byte budgets in
 * `scripts/lib/bundleBudgets.js` went UP against the merge base with
 * `develop` (or `main`), unless a commit on the branch carries a
 * `Ratchet-increase: <reason>` line, or RATCHET_INCREASE_REASON is set
 * (spec 153 G2, ADR 0012). Without it, a gate can be loosened by hand with
 * every check green. On the base branch itself it compares against HEAD, so
 * uncommitted edits are checked.
 */

"use strict";

const { spawnSync } = require("child_process");
const {
  flattenNumbers,
  budgetNumbers,
  increases,
  hasReasonLine,
} = require("../lib/ratchetIncrease");

function git(args) {
  const res = spawnSync("git", args, { encoding: "utf8" });
  return res.status === 0 ? res.stdout : null;
}

const BASELINE = "harness/checks/baselines/architecture-baseline.json";
const BUDGETS = "scripts/lib/bundleBudgets.js";

function mergeBase() {
  for (const branch of ["develop", "main"]) {
    const base = git(["merge-base", "HEAD", branch]);
    if (base) return base.trim();
  }
  return "HEAD";
}

const base = mergeBase();
const fs = require("fs");
const problems = [];

function check(file, parse) {
  const old = git(["show", `${base}:${file}`]);
  if (old === null) return;
  const delta = increases(parse(old), parse(fs.readFileSync(file, "utf8")));
  for (const d of delta) problems.push({ file, ...d });
}

check(BASELINE, (text) => flattenNumbers(JSON.parse(text)));
check(BUDGETS, budgetNumbers);

if (problems.length > 0) {
  const log = git(["log", "--format=%B%x00", `${base}..HEAD`]) ?? "";
  const reasoned =
    Boolean(process.env.RATCHET_INCREASE_REASON) ||
    hasReasonLine(log.split("\0"));
  if (!reasoned) {
    console.error(`\n✗  ${problems.length} ratchet value(s) rose:\n`);
    for (const p of problems) {
      console.error(`  ${p.file}: ${p.key} ${p.was} -> ${p.now}`);
    }
    console.error(
      "\n  Fix the code instead, or add a `Ratchet-increase: <reason>` line to a commit on this branch (ADR 0012).\n",
    );
    process.exit(1);
  }
}
console.log("✓  No ratchet value rose without a stated reason");
