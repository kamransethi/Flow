"use strict";
/**
 * harness/lib/worktreeCleanup.js — which linked worktrees are finished (ADR 0019).
 *
 * A worktree is removed only when its branch is merged into the base, it has no
 * uncommitted changes, it is not locked and its branch has had at least one
 * commit of its own (a fresh worktree branched from the base also looks merged).
 * Removal renames the worktree into a sibling `.trash` directory before git
 * prune and branch deletion, because on Windows a directory held as cwd cannot
 * be removed and `git worktree remove` drops its metadata before failing.
 * Used by harness/bin/clean-worktrees.js, harness/bin/session-start.js and
 * harness/bin/finish-feature.js.
 */

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const TRASH_DIR = ".trash";
// A `feature:start` worktree briefly has no `.git` entry while it is created.
const MIN_ORPHAN_AGE_MS = 60_000;

function git(cwd, args) {
  return execFileSync("git", ["-c", "core.autocrlf=false", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function gitOk(cwd, args) {
  try {
    git(cwd, args);
    return true;
  } catch {
    return false;
  }
}

/** Parses `git worktree list --porcelain`; the first entry is the main checkout. */
function parseWorktreeList(text) {
  return text
    .split(/\n\s*\n/)
    .map((block) => block.split("\n").filter(Boolean))
    .filter((lines) => lines.length > 0 && lines[0].startsWith("worktree "))
    .map((lines, index) => {
      const value = (key) => {
        const line = lines.find((l) => l === key || l.startsWith(`${key} `));
        return line === undefined ? undefined : line.slice(key.length).trim();
      };
      const ref = value("branch");
      return {
        path: value("worktree"),
        head: value("HEAD") || null,
        branch: ref ? ref.replace(/^refs\/heads\//, "") : null,
        locked: value("locked") !== undefined,
        lockReason: value("locked") || null,
        prunable: value("prunable") !== undefined,
        isMain: index === 0,
      };
    });
}

/** Ignored top-level paths a removal may delete: all of them can be rebuilt or are scratch.
 * Build outputs named `*.generated.<ext>` (scripts/build-webview.js) count too. */
const REGENERABLE = new Set([
  "node_modules",
  "dist",
  "out",
  ".vscode-test",
  "test-output",
  "test-results",
  "playwright-report",
  "coverage",
  "tmp",
  ".tmp",
  ".codegraph",
  ".DS_Store",
]);

/** Nested ignored build outputs a removal may delete: every build writes them again.
 * `npm run build:playwright-harness` → src/__tests__/playwright/harness/ (bundles, fonts,
 * icons, pdfjs); `npm run docs:build` → docs/site/.vitepress/{dist,cache}. */
const REGENERABLE_PREFIXES = [
  "src/__tests__/playwright/harness/",
  "docs/site/.vitepress/dist",
  "docs/site/.vitepress/cache",
];

function isRegenerable(p) {
  return (
    REGENERABLE.has(p.split("/")[0]) ||
    /\.generated\.[a-z]+$/.test(p) ||
    REGENERABLE_PREFIXES.some((prefix) => p.startsWith(prefix))
  );
}

/** Ignored paths in `git status --porcelain --ignored` output that no build regenerates. */
function keptIgnoredFiles(statusText) {
  return statusText
    .split("\n")
    .filter((line) => line.startsWith("!! "))
    .map((line) => line.slice(3).replace(/\/$/, ""))
    .filter((p) => !isRegenerable(p));
}

/** The cleanup decision for one worktree. */
function decide({
  isMain,
  branch,
  locked,
  merged,
  dirty,
  ownCommits,
  ignored = [],
}) {
  if (isMain) return { action: "keep", reason: "main checkout" };
  if (!branch) return { action: "keep", reason: "detached HEAD" };
  if (locked) return { action: "keep", reason: "locked" };
  if (dirty) return { action: "keep", reason: "uncommitted changes" };
  if (ignored.length > 0)
    return {
      action: "keep",
      reason: `ignored files that a removal would delete: ${ignored.slice(0, 3).join(", ")}`,
    };
  if (ownCommits === 0)
    return { action: "keep", reason: "no commits of its own yet" };
  if (!merged) return { action: "keep", reason: "not merged into the base" };
  return { action: "remove", reason: "merged and clean" };
}

function ownCommitCount(repo, branch) {
  try {
    return git(repo, ["reflog", "show", "--format=%gs", `refs/heads/${branch}`])
      .split("\n")
      .filter((entry) => entry && !entry.startsWith("branch:")).length;
  } catch {
    return 0;
  }
}

/** Directories under `.opencode/worktrees` that no git worktree registration owns.
 * A directory with a `.git` entry is kept: it may be a checkout git still needs. */
function unregisteredOrphans(repo, worktrees) {
  const root = path.join(repo, ".opencode", "worktrees");
  if (!fs.existsSync(root)) return [];
  const registered = new Set(worktrees.map((wt) => path.resolve(wt.path)));
  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== TRASH_DIR)
    .map((entry) => path.join(root, entry.name))
    .filter((dir) => {
      if (registered.has(path.resolve(dir))) return false;
      if (fs.existsSync(path.join(dir, ".git"))) return false;
      try {
        return Date.now() - fs.statSync(dir).mtimeMs > MIN_ORPHAN_AGE_MS;
      } catch {
        return false;
      }
    });
}

/** Every worktree of the repo at `repo` with its decision against `base`. */
function planCleanup(repo, base = "develop") {
  const worktrees = parseWorktreeList(
    git(repo, ["worktree", "list", "--porcelain"]),
  );
  const plan = worktrees.map((wt) => {
    const exists =
      !wt.isMain && !wt.prunable && gitOk(wt.path, ["rev-parse", "--git-dir"]);
    const status = exists
      ? git(wt.path, [
          "status",
          "--porcelain",
          "--ignored",
          "--untracked-files=normal",
        ])
      : "";
    const facts = {
      ...wt,
      locked: wt.locked,
      merged:
        wt.branch !== null &&
        gitOk(repo, [
          "merge-base",
          "--is-ancestor",
          `refs/heads/${wt.branch}`,
          base,
        ]),
      dirty: status.split("\n").some((line) => line && !line.startsWith("!! ")),
      ignored: keptIgnoredFiles(status),
      ownCommits: wt.branch ? ownCommitCount(repo, wt.branch) : 0,
    };
    return { ...facts, ...decide(facts) };
  });
  for (const dir of unregisteredOrphans(repo, worktrees)) {
    const branch = path.basename(dir);
    const ref = `refs/heads/${branch}`;
    const unmerged =
      gitOk(repo, ["rev-parse", "--verify", ref]) &&
      !gitOk(repo, ["merge-base", "--is-ancestor", ref, base]);
    plan.push({
      path: dir,
      head: null,
      branch,
      locked: false,
      lockReason: null,
      prunable: false,
      isMain: false,
      orphan: true,
      merged: !unmerged,
      dirty: false,
      ignored: [],
      ownCommits: 0,
      action: unmerged ? "keep" : "remove",
      reason: unmerged
        ? "unregistered leftover with unmerged branch"
        : "unregistered leftover checkout",
    });
  }
  return plan;
}

/**
 * Unlink top-level directory links before moving or deleting a checkout. On
 * Windows a junction to the main checkout's node_modules can make a recursive
 * delete remove the target contents instead of just the link. Returns false
 * when a link could not be removed, so the caller leaves the directory alone.
 */
function unlinkWorktreeLinks(wtPath) {
  let ok = true;
  for (const name of fs.readdirSync(wtPath)) {
    const entry = path.join(wtPath, name);
    try {
      if (fs.lstatSync(entry).isSymbolicLink()) fs.unlinkSync(entry);
    } catch {
      ok = false;
    }
  }
  return ok;
}

/** Move a worktree out of the way; refuses harmlessly when the directory is a cwd. */
function moveToTrash(wtPath) {
  const dir = path.join(path.dirname(wtPath), TRASH_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(
    dir,
    `${path.basename(wtPath)}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`,
  );
  try {
    fs.renameSync(wtPath, dest);
  } catch (err) {
    if (["EPERM", "EACCES", "EBUSY", "ENOTEMPTY"].includes(err && err.code)) {
      throw new Error(
        "directory is in use (a process holds it as its working directory)",
        { cause: err },
      );
    }
    throw err;
  }
  return dest;
}

function removeTrashed(trashed) {
  try {
    const stat = fs.lstatSync(trashed);
    if (stat.isDirectory() && !unlinkWorktreeLinks(trashed)) return;
  } catch {
    return;
  }
  try {
    fs.rmSync(trashed, {
      recursive: true,
      force: true,
      maxRetries: 3,
      retryDelay: 100,
    });
  } catch {
    // Left in .trash for the next cleanup to sweep.
  }
}

/** Sweeps the harness-owned `.opencode/worktrees/.trash` only. Entries whose
 * registered worktree path is missing are kept so a failed rollback can finish. */
function sweepTrash(repo, protectedNames, missingBases) {
  const dir = path.join(repo, ".opencode", "worktrees", TRASH_DIR);
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    if (protectedNames.has(name)) continue;
    if ([...missingBases].some((base) => name.startsWith(`${base}-`))) continue;
    removeTrashed(path.join(dir, name));
  }
  try {
    if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
  } catch {
    // Keep a non-empty or locked trash directory for next time.
  }
}

/** Removes the worktrees `planCleanup` marked for removal; returns what it removed. */
function applyCleanup(repo, plan, base = "develop") {
  const removed = [];
  const parkedTrash = new Set();
  const listed = parseWorktreeList(
    git(repo, ["worktree", "list", "--porcelain"]),
  );
  const checkedOut = new Set(listed.map((wt) => wt.branch).filter(Boolean));
  const missingBases = new Set(
    listed
      .filter((wt) => !wt.isMain && !fs.existsSync(wt.path))
      .map((wt) => path.basename(path.normalize(wt.path))),
  );
  for (const wt of plan.filter((entry) => entry.action === "remove")) {
    try {
      const ref = `refs/heads/${wt.branch}`;
      if (wt.orphan) {
        const trashed = moveToTrash(wt.path);
        try {
          if (
            !checkedOut.has(wt.branch) &&
            gitOk(repo, ["rev-parse", "--verify", ref]) &&
            gitOk(repo, ["merge-base", "--is-ancestor", ref, base])
          ) {
            git(repo, ["update-ref", "-d", ref]);
          }
        } catch (err) {
          try {
            fs.renameSync(trashed, wt.path);
          } catch {
            parkedTrash.add(path.basename(trashed));
          }
          throw err;
        }
        removeTrashed(trashed);
        removed.push(wt);
        continue;
      }
      const sha = git(repo, ["rev-parse", ref]);
      // `git branch -d` checks against HEAD, which need not be the base. Delete the
      // ref only while it still points at a commit the base contains.
      git(repo, ["merge-base", "--is-ancestor", sha, base]);
      const exists = fs.existsSync(wt.path);
      const trashed = exists ? moveToTrash(wt.path) : null;
      try {
        git(repo, ["update-ref", "-d", ref, sha]);
      } catch (err) {
        // The ref is still live: put the directory back so the worktree stays
        // registered and nothing is lost; a later cleanup retries it.
        if (trashed) {
          try {
            fs.renameSync(trashed, wt.path);
          } catch {
            parkedTrash.add(path.basename(trashed));
          }
        }
        throw err;
      }
      if (parkedTrash.size === 0) gitOk(repo, ["worktree", "prune"]);
      if (trashed) removeTrashed(trashed);
      checkedOut.delete(wt.branch);
      removed.push(wt);
    } catch (err) {
      wt.action = "keep";
      wt.reason = `remove failed: ${
        String(err.stderr || err.message)
          .trim()
          .split("\n")[0]
      }`;
    }
  }
  sweepTrash(repo, parkedTrash, missingBases);
  if (parkedTrash.size === 0) gitOk(repo, ["worktree", "prune"]);
  return removed;
}

function formatPlan(plan) {
  return plan
    .filter((wt) => !wt.isMain)
    .map(
      (wt) =>
        `${wt.action.padEnd(6)} ${(wt.branch || (wt.orphan ? "(orphan)" : "(detached)")).padEnd(40)} ${wt.reason}  ${wt.path}`,
    )
    .join("\n");
}

module.exports = {
  parseWorktreeList,
  decide,
  keptIgnoredFiles,
  planCleanup,
  applyCleanup,
  formatPlan,
  git,
};
