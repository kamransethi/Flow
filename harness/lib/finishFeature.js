"use strict";
/**
 * harness/lib/finishFeature.js — finish a feature branch built in a worktree
 * (ADR 0019, ADR 0029): pass the gate, merge it into the base, record its cost
 * row in the owning spec's cost.md and remove its branch notes on the base,
 * test when the merge brings in new base commits, remove the finished worktrees
 * (its own too, unless another process holds it as cwd; then the worktree stays
 * registered and clean for the next session:start or clean-worktrees --apply).
 * Refuses before merging anything when a checkout is dirty or no spec is
 * associated with the branch; never stashes, force-removes or deletes an
 * unmerged branch.
 */

const fs = require("fs");
const path = require("path");
const {
  planCleanup,
  applyCleanup,
  parseWorktreeList,
  git,
} = require("./worktreeCleanup");
const { ledgerRow, costFileHeader } = require("./agentCost");
const { branchSlug } = require("./sessionState");
const { normalizeSpecDir, readSpecAssociation } = require("./featureSpec");

/** Cheap finish checks; run before enqueue and authoritatively inside the queue lock. */
function preflightFinish({ repo, branch, base = "develop", spec }) {
  const worktrees = parseWorktreeList(
    git(repo, ["worktree", "list", "--porcelain"]),
  );
  const feature = worktrees.find((wt) => wt.branch === branch);
  if (!feature || feature.isMain)
    throw new Error(`${branch} is not checked out in a linked worktree.`);
  // `git worktree list` prints forward slashes on Windows; use native paths
  // everywhere a caller compares the returned path with path.join().
  const featurePath = path.normalize(feature.path);
  if (git(featurePath, ["status", "--porcelain"]) !== "") {
    throw new Error(
      `${branch} has changes in ${featurePath}. Commit them (or remove them) first.`,
    );
  }
  const baseCheckout = worktrees.find((wt) => wt.branch === base);
  const basePath = baseCheckout ? path.normalize(baseCheckout.path) : undefined;
  if (
    baseCheckout &&
    git(basePath, ["status", "--porcelain", "--untracked-files=no"]) !== ""
  ) {
    throw new Error(
      `${base} has uncommitted changes in ${basePath}. Ask the owner before committing them; nothing was merged.`,
    );
  }

  const specRel =
    normalizeSpecDir(featurePath, spec) ||
    normalizeSpecDir(featurePath, readSpecAssociation(featurePath));
  if (!specRel) {
    throw new Error(
      `No spec is associated with ${branch}; feature:finish records the run's cost row in the owning spec's cost.md. Create or name the spec (npm run spec:new -- <name>) and run feature:finish again with --spec specs/<NNN>-<name>.`,
    );
  }
  return { worktrees, feature, featurePath, baseCheckout, basePath, specRel };
}

async function finishFeature({
  repo,
  branch,
  base = "develop",
  spec,
  runTests,
  measure,
  today = new Date().toISOString().slice(0, 10),
  log = () => {},
  gate = () => true,
}) {
  const { featurePath, baseCheckout, basePath, specRel } = preflightFinish({
    repo,
    branch,
    base,
    spec,
  });

  if (!(await gate(featurePath))) {
    throw new Error(
      `The gate failed in ${featurePath}; nothing was merged. Fix it and run finish-feature again.`,
    );
  }

  const { summary, commits } = measure({
    repo,
    branch,
    worktree: featurePath,
    base,
  });
  const row = ledgerRow(summary, { date: today, branch, commits });
  const notes = `harness/state/branches/${branchSlug(branch)}.md`;
  const recordState = (dir) => {
    const costRel = `${specRel}/cost.md`;
    if (!fs.existsSync(path.join(dir, specRel))) {
      throw new Error(
        `${specRel} does not exist in ${dir}; cannot record the run's cost.`,
      );
    }
    const costAbs = path.join(dir, costRel);
    const header = costFileHeader(specRel);
    const existing = fs.existsSync(costAbs)
      ? `${fs.readFileSync(costAbs, "utf8").replace(/\s*$/, "")}\n`
      : header;
    fs.writeFileSync(costAbs, `${existing}${row}\n`);
    git(dir, ["add", costRel]);
    if (fs.existsSync(path.join(dir, notes))) git(dir, ["rm", "-q", notes]);
    git(dir, [
      "commit",
      "-q",
      "-m",
      `chore(state): record the cost of ${branch}`,
    ]);
    log(`Recorded: ${row} in ${costRel}`);
  };

  let testDir;
  let fastForward;
  if (baseCheckout) {
    const baseHead = git(basePath, ["rev-parse", "HEAD"]);
    const mergeBase = git(basePath, ["merge-base", "HEAD", branch]);
    try {
      git(basePath, ["merge", "--no-edit", branch]);
    } catch (err) {
      // Name the conflicted files before the abort clears them (spec 209).
      let details = "";
      try {
        const conflicted = git(basePath, [
          "diff",
          "--name-only",
          "--diff-filter=U",
        ])
          .split(/\r?\n/)
          .filter(Boolean);
        const status = git(basePath, ["status", "--short"])
          .split(/\r?\n/)
          .filter(Boolean)
          .slice(0, 15);
        if (conflicted.length > 0) {
          details += `\nConflicted files:\n${conflicted
            .map((file) => `  ${file}`)
            .join("\n")}`;
        }
        if (status.length > 0) {
          details += `\nBase status:\n${status.map((line) => `  ${line}`).join("\n")}`;
        }
      } catch {
        // Diagnostics are best-effort; the git error below always prints.
      }
      try {
        git(basePath, ["merge", "--abort"]);
      } catch {
        // nothing to abort
      }
      throw new Error(
        `Merging ${branch} into ${base} failed; the merge was aborted.${details}\n${String(err.stderr || err.message).trim()}`,
        { cause: err },
      );
    }
    // Record on the base after the merge so the cost row lives in the owning
    // spec and the shared checkout never conflicts on a central ledger.
    try {
      recordState(basePath);
    } catch (err) {
      throw new Error(
        `Merged ${branch} into ${base}, but recording the cost row and branch notes failed in ${basePath}; the merge stays and ${featurePath} is kept. Fix and commit ${specRel}/cost.md and the branch note on ${base}.\n${String(err.stderr || err.message).trim()}`,
        { cause: err },
      );
    }
    testDir = basePath;
    // A fast-forward has no base commits the gate has not seen; retesting the
    // tree there only repeats the gate's Jest run.
    fastForward = baseHead === mergeBase;
  } else {
    // no checkout has the base: only a fast-forward is possible, and the tree is the feature's
    recordState(featurePath);
    git(featurePath, ["fetch", "-q", ".", `${branch}:${base}`]);
    testDir = featurePath;
    fastForward = true;
  }
  if (fastForward) {
    log(
      `Merged ${branch} into ${base} (fast-forward); skipping the duplicate test run.`,
    );
  } else {
    log(`Merged ${branch} into ${base}. Running the tests in ${testDir}.`);
    if (!runTests(testDir)) {
      throw new Error(
        `The tests failed on ${base} after the merge. The merge stays and ${featurePath} is kept; fix forward on ${base}.`,
      );
    }
  }

  const plan = planCleanup(repo, base);
  const removed = applyCleanup(repo, plan, base)
    .map((wt) => wt.branch)
    .filter(Boolean);
  const mine = plan.find((wt) => !wt.orphan && wt.branch === branch);
  const kept = mine && mine.action === "keep" ? mine : null;
  if (removed.length) {
    log(`Removed worktrees: ${removed.join(", ")}`);
  } else if (!kept) {
    log("No worktree was finished.");
  }
  if (kept) {
    log(
      `Worktree for ${branch} kept: ${kept.reason}. Run session:start or clean-worktrees --apply from the main checkout later to remove it.`,
    );
  }
  return { removed, row, worktree: featurePath, spec: specRel };
}

module.exports = { finishFeature, preflightFinish };
