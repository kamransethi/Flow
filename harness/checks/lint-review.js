#!/usr/bin/env node
/**
 * harness/checks/lint-review.js
 *
 * Gate check (spec 279): when the branch changes a mandatory review path
 * (`src/shared/`, `harness/`, `.opencode/agents/`, security boundaries), a
 * `specs/<NNN>-<name>/review.md` metadata block must cover the current diff:
 *
 *   - **Base**: <merge-base sha>
 *   - **Head**: <reviewed commit sha>
 *   - **Reviewer**: <session or agent>
 *   - **Model**: <provider/model>
 *   - **Verdict**: pass | needs-changes
 *
 * `Head` must be an ancestor of HEAD and only `specs/` or `harness/state/`
 * may change after it. `needs-changes` needs an `Owner disposition` line.
 * This is a gate level, not part of `lint:all`, so pre-commit does not block
 * the first commit before the review runs.
 *
 * Run:  node harness/checks/lint-review.js        (npm run lint:review)
 * Env:  LINT_REVIEW_ROOT  scan a different root (tests)
 *       LINT_REVIEW_BASE  base ref (default develop)
 */

"use strict";

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const {
  isMandatoryTrigger,
  parseReviewBlocks,
  requiresReview,
  validateReviewBlock,
} = require("../lib/reviewPolicy");

function git(root, args) {
  const result = spawnSync("git", ["-C", root, ...args], {
    encoding: "utf8",
  });
  if (result.status !== 0) return null;
  return (result.stdout || "").trim();
}

function resolveBase(root, base) {
  for (const ref of [base, `origin/${base}`]) {
    if (git(root, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`])) {
      return ref;
    }
  }
  return null;
}

function changedFiles(root, baseRef) {
  const files = new Set();
  const add = (output) => {
    for (const line of String(output || "").split(/\r?\n/)) {
      const file = line.trim();
      if (file) files.add(file);
    }
  };
  add(git(root, ["diff", "--name-only", `${baseRef}...HEAD`]));
  add(git(root, ["diff", "--name-only", "HEAD"]));
  add(git(root, ["ls-files", "--others", "--exclude-standard"]));
  return [...files];
}

function reviewFiles(root) {
  const specsDir = path.join(root, "specs");
  if (!fs.existsSync(specsDir)) return [];
  return fs
    .readdirSync(specsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{3}-/.test(entry.name))
    .map((entry) => `specs/${entry.name}/review.md`)
    .filter((rel) => fs.existsSync(path.join(root, rel)))
    .sort();
}

function lintReview(root, { base = "develop" } = {}) {
  const problems = [];
  if (!fs.existsSync(path.join(root, ".git"))) {
    return { checked: 0, problems: [] };
  }
  const baseRef = resolveBase(root, base);
  if (!baseRef) {
    return {
      checked: 0,
      problems: [`base ref "${base}" not found; cannot verify review coverage`],
    };
  }
  const changed = changedFiles(root, baseRef);
  if (!requiresReview(changed)) {
    return { checked: 0, problems: [] };
  }
  const mergeBase =
    git(root, ["merge-base", baseRef, "HEAD"]) ||
    git(root, ["rev-parse", "HEAD"]);
  const files = reviewFiles(root);
  if (files.length === 0) {
    problems.push(
      `changes touch mandatory review paths (${changed.filter(isMandatoryTrigger).slice(0, 5).join(", ")}) but no specs/*/review.md exists; run flow-review (flow-reviewer agent) and record the metadata block`,
    );
    return { checked: 0, problems };
  }
  const blockProblems = [];
  for (const rel of files) {
    const text = fs.readFileSync(path.join(root, rel), "utf8");
    const blocks = parseReviewBlocks(text);
    if (blocks.length === 0) {
      blockProblems.push(
        `${rel} has no metadata block (Base/Head/Reviewer/Model/Verdict)`,
      );
      continue;
    }
    for (const block of blocks) {
      const head = String(block.head || "").trim();
      const headIsAncestor =
        Boolean(head) &&
        git(root, ["merge-base", "--is-ancestor", head, "HEAD"]) !== null;
      const changedAfterHead = headIsAncestor
        ? [
            ...(git(root, ["diff", "--name-only", head]) || "").split(/\r?\n/),
            ...(
              git(root, ["ls-files", "--others", "--exclude-standard"]) || ""
            ).split(/\r?\n/),
          ].filter(Boolean)
        : [];
      const result = validateReviewBlock(block, {
        mergeBase,
        headIsAncestor,
        changedAfterHead,
      });
      if (result.ok) return { checked: 1, problems: [] };
      for (const problem of result.problems) {
        blockProblems.push(`${rel}: ${problem}`);
      }
    }
  }
  problems.push(...blockProblems);
  return { checked: files.length, problems };
}

function main() {
  const root = process.env.LINT_REVIEW_ROOT
    ? path.resolve(process.env.LINT_REVIEW_ROOT)
    : path.resolve(__dirname, "../..");
  const base = process.env.LINT_REVIEW_BASE || "develop";
  const result = lintReview(root, { base });
  if (result.problems.length === 0) {
    console.log(
      result.checked > 0
        ? `lint:review  OK (${result.checked} review artifact(s) cover the diff)`
        : "lint:review  OK (no mandatory review paths changed)",
    );
    return 0;
  }
  for (const problem of result.problems) {
    console.log(`lint:review  ${problem}`);
  }
  console.log(
    `${result.problems.length} review problem(s). See harness/docs/WORKFLOW.md § Review and .agents/skills/flow-review/SKILL.md.`,
  );
  return 1;
}

if (require.main === module) process.exit(main());

module.exports = { lintReview, main };
