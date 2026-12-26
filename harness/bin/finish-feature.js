#!/usr/bin/env node
/**
 * Finishes a feature branch built in a worktree (ADR 0019, ADR 0029; AGENTS.md
 * gate 7): waits in the repo-wide finish queue, runs the gate unless this HEAD
 * already passed it, merges into develop, records the cost row in the owning
 * spec's cost.md (the spec recorded by feature:start or passed with --spec) and
 * removes the branch notes there, runs `npm install` and `npm test` there when
 * the merge brought in new base commits (a fast-forward reuses the gate's test
 * run), removes every finished worktree and its branch, then pushes. The queue
 * is held from before the gate through the push and released in finally.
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
const { finishFeature, preflightFinish } = require("../lib/finishFeature");
const {
  createLifecycleQueue,
  resolveQueueDir,
} = require("../lib/lifecycleQueue");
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
    error(`The worktree was finished locally, but push failed: ${err.message}`);
    return false;
  }
}

async function runFinishCli(args = [], deps = {}) {
  const log = deps.log || ((line) => console.log(line));
  const error = deps.error || ((line) => console.error(line));
  const noPush = args.includes("--no-push");
  const baseIndex = args.indexOf("--base");
  const base = baseIndex >= 0 ? args[baseIndex + 1] : "develop";
  const specIndex = args.indexOf("--spec");
  const spec = specIndex >= 0 ? args[specIndex + 1] : undefined;
  const cwd = fs.realpathSync(deps.cwd || process.cwd());
  const here = deps.here || git(cwd, ["rev-parse", "--show-toplevel"]);
  const mainCheckout =
    deps.mainCheckout ||
    git(here, [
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

  const finish = deps.finishFeature || finishFeature;
  const preflight = deps.preflight || preflightFinish;
  const measureFn = deps.measure || measure;
  const runTestsFn = deps.runTests || ((dir) => runTests(dir, branch));
  const pushFn = deps.push || pushBranch;

  let featurePath;
  try {
    featurePath = preflight({
      repo: mainCheckout,
      branch,
      base,
      spec,
    }).featurePath;
  } catch (err) {
    error(err.message);
    return 1;
  }

  const queue =
    deps.queue ||
    createLifecycleQueue({
      queueDir: deps.queueDir || resolveQueueDir(cwd),
      log: (line) => log(`finish-queue: ${line}`),
      ...(deps.queueOptions || {}),
    });
  const token =
    deps.queueToken !== undefined
      ? deps.queueToken
      : process.env.FLOW_LIFECYCLE_QUEUE_TOKEN;
  // Do not leak the internal re-entrancy token to gate/test descendants.
  if (deps.queueToken === undefined)
    delete process.env.FLOW_LIFECYCLE_QUEUE_TOKEN;

  const abort = new AbortController();
  let handle = null;
  let interruptedSignal = null;
  const onSignal = (signal) => {
    interruptedSignal = signal;
    if (!handle) abort.abort();
  };
  const sigint = () => onSignal("SIGINT");
  const sigterm = () => onSignal("SIGTERM");
  if (!deps.noSignals) {
    process.on("SIGINT", sigint);
    process.on("SIGTERM", sigterm);
  }
  const detachSignals = () => {
    if (deps.noSignals) return;
    process.off("SIGINT", sigint);
    process.off("SIGTERM", sigterm);
  };

  try {
    handle = await queue.acquire({
      branch,
      base,
      worktree: featurePath,
      command: "feature:finish",
      token,
      signal: abort.signal,
    });
  } catch (err) {
    detachSignals();
    if (err.code === "QUEUE_ABORTED") {
      error("Interrupted while waiting for the finish queue.");
      return interruptedSignal === "SIGTERM" ? 143 : 130;
    }
    error(err.message);
    return 1;
  }

  let code = 0;
  try {
    const gateFn =
      deps.gate ||
      ((dir) =>
        gate(dir, {
          base,
          branch,
          queueToken: handle.token,
          noSignals: true,
        }));
    const { removed, worktree } = await finish({
      repo: mainCheckout,
      branch,
      base,
      spec,
      runTests: runTestsFn,
      measure: measureFn,
      gate: gateFn,
      log,
    });
    const ok = afterFinish({
      mainCheckout,
      base,
      branch,
      removed,
      worktree,
      cwd,
      noPush,
      push: pushFn,
      log,
      error,
    });
    code = ok ? 0 : 1;
    if (interruptedSignal && code === 0)
      code = interruptedSignal === "SIGTERM" ? 143 : 130;
  } catch (err) {
    error(err.message);
    code = 1;
  } finally {
    try {
      await handle.release();
    } catch (releaseErr) {
      error(`finish-queue: could not release queue: ${releaseErr.message}`);
      if (code === 0) code = 1;
    }
    detachSignals();
  }
  return code;
}

async function main(args = process.argv.slice(2), deps = {}) {
  return runFinishCli(args, deps);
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

module.exports = { afterFinish, runFinishCli, main };
if (require.main === module) {
  main().then(
    (code) => process.exit(code),
    (err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    },
  );
}
