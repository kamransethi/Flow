#!/usr/bin/env node
/**
 * Prints the session state an agent reads first (ADR 0019) and removes the
 * finished worktrees of earlier sessions (ADR 0019).
 *
 *   node harness/bin/session-start.js             plain text
 *   node harness/bin/session-start.js --no-clean  report finished worktrees only
 *
 * Never fails the session: on any error it prints what it could.
 */
"use strict";

const fs = require("fs");
const { spawnSync } = require("child_process");
const path = require("path");
const { planCleanup, applyCleanup, git } = require("../lib/worktreeCleanup");
const { pruneScratch } = require("../lib/scratch");
const {
  branchSlug,
  buildSessionContext,
  compareFragmentNames,
} = require("../lib/sessionState");
const {
  checkReviewerModels,
  formatReviewerModelStatus,
} = require("../lib/reviewerModel");

function readOrNull(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

/**
 * Handoff fragments under harness/state/handoffs/ in file-name order (spec
 * 209): one file per session; the digest shows each file's name and its first
 * non-heading line. A missing folder is silent (no handoffs yet).
 */
function readHandoffs(worktree) {
  const dir = path.join(worktree, "harness", "state", "handoffs");
  let names;
  try {
    names = fs
      .readdirSync(dir)
      .filter((name) => name.endsWith(".md") && name !== "README.md")
      .sort(compareFragmentNames);
  } catch {
    return [];
  }
  const out = [];
  for (const name of names) {
    const text = readOrNull(path.join(dir, name)) ?? "";
    const summary =
      text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line && !line.startsWith("#")) || "(no summary)";
    out.push({ name, summary });
  }
  return out;
}

/**
 * Feedback fragments under harness/state/feedback/ in file-name order (spec
 * 209): one file per finished run, each carrying one markdown table row.
 * Returns null when the folder is missing (the digest reports it missing).
 */
function readFeedbackFragments(worktree) {
  const dir = path.join(worktree, "harness", "state", "feedback");
  let names;
  try {
    names = fs
      .readdirSync(dir)
      .filter((name) => name.endsWith(".md") && name !== "README.md")
      .sort(compareFragmentNames);
  } catch {
    return null;
  }
  const rows = [];
  for (const name of names) {
    const text = readOrNull(path.join(dir, name)) ?? "";
    const row = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.startsWith("|"));
    if (row) rows.push({ name, row });
  }
  return rows;
}

/**
 * Read-only sync state vs origin/develop (spec 243): best-effort fetch with a
 * short timeout, then ahead/behind and dirty counts. Never pulls, never
 * fails the session; null when origin/develop cannot be read.
 */
function syncState(worktree) {
  try {
    spawnSync("git", ["fetch", "--quiet", "origin", "develop"], {
      cwd: worktree,
      timeout: 15000,
      stdio: "ignore",
    });
    const counts = git(worktree, [
      "rev-list",
      "--left-right",
      "--count",
      "HEAD...origin/develop",
    ])
      .trim()
      .split(/\s+/)
      .map(Number);
    if (counts.length !== 2 || counts.some(Number.isNaN)) return null;
    const dirty = git(worktree, ["status", "--porcelain"])
      .split("\n")
      .filter(Boolean).length;
    return { ahead: counts[0], behind: counts[1], dirty };
  } catch {
    return null;
  }
}

function context() {
  const worktree = git(process.cwd(), ["rev-parse", "--show-toplevel"]);
  const branch = git(worktree, ["branch", "--show-current"]) || "(detached)";
  // Heal worktrees created before tmp/ was scaffolded (spec 209); best-effort
  // so a read-only checkout still prints the session state.
  try {
    fs.mkdirSync(path.join(worktree, "tmp"), { recursive: true });
  } catch {
    // Ignore: tmp/ is scratch; state still prints.
  }
  // Finished worktrees (merged, clean, only rebuildable ignored files, no live
  // session lock) go now, so they never pile up (ADR 0019). --no-clean reports only.
  let plan;
  let removed = [];
  try {
    const mainCheckout = git(worktree, [
      "rev-parse",
      "--path-format=absolute",
      "--git-common-dir",
    ]).replace(/[\\/]\.git$/, "");
    plan = planCleanup(mainCheckout).filter((wt) => wt.path !== worktree);
    if (!process.argv.includes("--no-clean")) {
      removed = applyCleanup(mainCheckout, plan, "develop");
      plan = plan.filter((wt) => !removed.includes(wt));
      try {
        // Scratch is best-effort; a locked file waits for the next session.
        pruneScratch(mainCheckout);
      } catch {
        // Ignore scratch cleanup errors; state still prints.
      }
    }
  } catch {
    plan = [];
  }
  let reviewerModelStatus = null;
  try {
    reviewerModelStatus = formatReviewerModelStatus(
      checkReviewerModels(worktree),
    );
  } catch {
    // Best-effort: session start still prints the rest of the state.
  }
  return buildSessionContext({
    branch,
    worktree,
    sync: syncState(worktree),
    reviewerModelStatus,
    state: readOrNull(path.join(worktree, "harness", "state", "STATE.md")),
    branchNotes: readOrNull(
      path.join(
        worktree,
        "harness",
        "state",
        "branches",
        `${branchSlug(branch)}.md`,
      ),
    ),
    handoffs: readHandoffs(worktree),
    plan,
    removed,
    feedback: readFeedbackFragments(worktree),
    scriptNames: scriptNames(worktree),
  });
}

/** npm script names of the checkout, so the digest flags only real check-ids. */
function scriptNames(worktree) {
  const pkg = readOrNull(path.join(worktree, "package.json"));
  try {
    return Object.keys(JSON.parse(pkg ?? "{}").scripts ?? {});
  } catch {
    return [];
  }
}

let text;
try {
  text = context();
} catch (err) {
  text = `# Flow session state (harness/bin/session-start.js)\n\nCould not read the state: ${err.message}\n`;
}

process.stdout.write(text);
