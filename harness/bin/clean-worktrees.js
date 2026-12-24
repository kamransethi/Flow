#!/usr/bin/env node
/**
 * Lists linked worktrees and removes the finished ones (ADR 0019): merged into
 * the base, clean, unlocked, with at least one commit of their own. Deletes the
 * branch only while the base contains it (never -D, never --force).
 *
 *   node harness/bin/clean-worktrees.js                 report only
 *   node harness/bin/clean-worktrees.js --apply         remove
 *   node harness/bin/clean-worktrees.js --base develop  base branch (default develop)
 */
"use strict";

const {
  planCleanup,
  applyCleanup,
  formatPlan,
  git,
} = require("../lib/worktreeCleanup");

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const baseIndex = args.indexOf("--base");
const base = baseIndex >= 0 ? args[baseIndex + 1] : "develop";

const repo = git(process.cwd(), [
  "rev-parse",
  "--path-format=absolute",
  "--git-common-dir",
]).replace(/[\\/]\.git$/, "");
const plan = planCleanup(repo, base);
if (apply) applyCleanup(repo, plan, base);

const report = formatPlan(plan);
console.log(report || "No linked worktrees.");
if (!apply && plan.some((wt) => wt.action === "remove")) {
  console.log(
    "\nDry run. Re-run with --apply to remove the worktrees marked remove.",
  );
}
