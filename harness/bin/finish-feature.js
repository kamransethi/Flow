#!/usr/bin/env node
/**
 * Finishes a feature branch built in a worktree (ADR 0019, ADR 0029; AGENTS.md
 * gate 7): runs the gate unless this HEAD already passed it, merges into
 * develop, records the cost row in the owning spec's cost.md (the spec recorded
 * by feature:start or passed with --spec) and removes the branch notes there,
 * runs `npm install` and `npm test` there when the merge brought in new base
 * commits (a fast-forward reuses the gate's test run), then removes every
 * finished worktree and its branch — the feature's own worktree too, even when
 * the agent session locked it.
 *
 * Run it from the feature worktree or, with the branch name, from anywhere:
 *   node harness/bin/finish-feature.js                 the current branch
 *   node harness/bin/finish-feature.js feat/x [--base develop] [--spec specs/<NNN>-<name>] [--no-push]
 *
 * Pushes the base branch to origin after a successful finish (wave:finish
 * passes --no-push and pushes once its manifest commits are in).
 *
 * When it removes the directory the shell is in, it says so last: the agent
 * then leaves the worktree (cd to the main checkout).
 */
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { finishFeature } = require("../lib/finishFeature");
const { pushBranch } = require("../lib/gitPush");
const { measure } = require("./agent-cost");
const { gate } = require("./gate");
const { git } = require("../lib/worktreeCleanup");

function afterFinish({
  mainCheckout,
  base,
  branch,
  removed,
  worktree,
  cwd,
  noPush,
  push = pushBranch,
  log = (line) => console.log(line),
  error = (line) => console.error(line),
}) {
  const inside = cwd === worktree || cwd.startsWith(worktree + path.sep);
  if (removed.includes(branch) && inside) {
    log(
      `\nThe worktree you are in (${worktree}) is removed. Leave it now: cd ${mainCheckout}`,
    );
  }
  if (noPush) return true;
  try {
    push(mainCheckout, base);
    log(`Pushed ${base} to origin.`);
    return true;
  } catch (err) {
    error(
      `The worktree was finished locally, but push failed: ${err.message}`,
    );
    return false;
  }
}

function main() {
  const args = process.argv.slice(2);
  const noPush = args.includes("--no-push");
  const baseIndex = args.indexOf("--base");
  const base = baseIndex >= 0 ? args[baseIndex + 1] : "develop";
  const specIndex = args.indexOf("--spec");
  const spec = specIndex >= 0 ? args[specIndex + 1] : undefined;
  const cwd = fs.realpathSync(process.cwd());
  const here = git(cwd, ["rev-parse", "--show-toplevel"]);
  const mainCheckout = git(here, [
    "rev-parse",
    "--path-format=absolute",
    "--git-common-dir",
  ]).replace(/[\\/]\.git$/, "");
  const branchArg = args.find(
    (a, i) =>
      !a.startsWith("--") &&
      !(baseIndex >= 0 && i === baseIndex + 1) &&
      !(specIndex >= 0 && i === specIndex + 1),
  );
  const branch = branchArg || git(here, ["branch", "--show-current"]);

  try {
    const { removed, worktree } = finishFeature({
      repo: mainCheckout,
      branch,
      base,
      spec,
      runTests: (dir) => runTests(dir, branch),
      measure,
      gate: (dir) => gate(dir, { base }),
      log: (line) => console.log(line),
    });
    const ok = afterFinish({
      mainCheckout,
      base,
      branch,
      removed,
      worktree,
      cwd,
      noPush,
    });
    if (!ok) process.exit(1);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}

function runTests(dir, branch) {
  const logFile = path.join(
    process.env.FLOW_JOB_DIR
      ? path.join(process.env.FLOW_JOB_DIR, "tmp")
      : os.tmpdir(),
    `flow-finish-${branch.replace(/[^\w.-]+/g, "-")}-test.log`,
  );
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const out = fs.openSync(logFile, "w");
  const npm = (npmArgs) =>
    spawnSync("npm", npmArgs, {
      cwd: dir,
      stdio: ["ignore", out, out],
      shell: process.platform === "win32",
    });
  let r = npm(["install", "--no-save", "--no-audit", "--no-fund"]);
  if (r.status === 0) r = npm(["test"]);
  fs.closeSync(out);
  if (r.status !== 0) {
    console.error(
      fs.readFileSync(logFile, "utf8").split("\n").slice(-40).join("\n"),
    );
    console.error(`Full test output: ${logFile}`);
  }
  return r.status === 0;
}

module.exports = { afterFinish };
if (require.main === module) main();
