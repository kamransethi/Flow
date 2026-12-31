"use strict";
/**
 * harness/lib/gitPush.js — push the finished base branch to origin (ADR 0019,
 * ADR 0033). Lifecycle entry points call this after their local commits and
 * cleanup; a rejected non-fast-forward push gets one pull-and-retry (spec 209);
 * a remaining failure leaves the local commits in place and prints a recovery
 * command, never a force-push.
 */

const { spawnSync } = require("child_process");

function defaultRun(repo, args) {
  return spawnSync("git", ["-c", "core.autocrlf=false", ...args], {
    cwd: repo,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

const REJECTED = /rejected|non-fast-forward|fetch first/i;

function detailOf(result) {
  return `${result.stderr || ""}${result.stdout || ""}`.trim();
}

function pushBranch(repo, branch = "develop", { run = defaultRun } = {}) {
  if (!branch) throw new Error("pushBranch needs a branch name.");
  if (branch === "main" || branch === "master") {
    throw new Error(`Refusing to push ${branch}: it is off-limits for the harness.`);
  }
  let result = run(repo, ["push", "origin", branch]);
  if (!result.error && result.status === 0) return result.stdout || "";
  // The base moved on while we worked: merge origin's commits (never rebase or
  // force) and retry the same push once.
  let pullFailure = null;
  if (!result.error && REJECTED.test(detailOf(result))) {
    const pull = run(repo, ["pull", "--no-rebase", "origin", branch]);
    if (!pull.error && pull.status === 0) {
      result = run(repo, ["push", "origin", branch]);
      if (!result.error && result.status === 0) return result.stdout || "";
    } else {
      pullFailure = pull.error
        ? `pull could not start: ${pull.error.message}`
        : detailOf(pull) || "pull failed";
    }
  }
  if (result.error) {
    throw new Error(
      `git push origin ${branch} could not start: ${result.error.message}\n` +
        `Local commits are kept. Recovery: git push origin ${branch}`,
    );
  }
  const detail = detailOf(result);
  const pullNote = pullFailure
    ? `\nThe recovery pull (git pull --no-rebase origin ${branch}) failed:\n${pullFailure}\nResolve the conflict or abort the merge (git merge --abort) in ${repo} before pushing again.`
    : "";
  throw new Error(
    `git push origin ${branch} failed${detail ? `:\n${detail}` : "."}${pullNote}\n` +
      `Local commits are kept. Recovery: git push origin ${branch}`,
  );
}

module.exports = { pushBranch };
