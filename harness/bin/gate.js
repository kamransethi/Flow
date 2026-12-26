#!/usr/bin/env node
/**
 *
 *   node harness/bin/gate.js            run it (npm run gate)
 *   node harness/bin/gate.js --check    exit 0 when HEAD already passed
 *
 * A stamped clean HEAD returns immediately without touching the lifecycle
 * queue. Otherwise the gate waits in the same repo-wide FIFO queue as finishes
 * (ADR 0038), rechecks the stamp inside the queue, runs the required levels
 * while holding it and releases it in finally.
 */

"use strict";

const fs = require("fs");
const { spawnSync } = require("child_process");
const {
  gatePassed,
  runGate,
  stepsFor,
  tierFor,
  stampRefusal,
} = require("../lib/gate");
const {
  createLifecycleQueue,
  resolveQueueDir,
} = require("../lib/lifecycleQueue");
const { git } = require("../lib/worktreeCleanup");

function exitForSignal(signal) {
  return signal === "SIGTERM" ? 143 : 130;
}

async function gate(
  worktree,
  {
    base = "develop",
    log = (line) => console.log(line),
    error = (line) => console.error(line),
    gatePassed: passed = gatePassed,
    runGate: run = runGate,
    queue: suppliedQueue,
    queueOptions = {},
    queueToken,
    branch: branchOption,
    noSignals = false,
    signal: externalSignal,
  } = {},
) {
  const firstSteps = stepsFor(worktree, base);
  if (passed(worktree, firstSteps)) {
    log("gate: already passed on this HEAD.");
    return true;
  }

  const queue =
    suppliedQueue ||
    createLifecycleQueue({
      queueDir: resolveQueueDir(worktree),
      log: (line) => log(`gate-queue: ${line}`),
      ...queueOptions,
    });
  const branch =
    branchOption !== undefined
      ? branchOption
      : git(worktree, ["branch", "--show-current"]) || "detached";

  const abort = new AbortController();
  let handle = null;
  let interruptedSignal = null;
  const onSignal = (signal) => {
    interruptedSignal = signal;
    if (!handle) abort.abort();
  };
  const sigint = () => onSignal("SIGINT");
  const sigterm = () => onSignal("SIGTERM");
  if (!noSignals) {
    process.on("SIGINT", sigint);
    process.on("SIGTERM", sigterm);
  }
  const detachSignals = () => {
    if (noSignals) return;
    process.off("SIGINT", sigint);
    process.off("SIGTERM", sigterm);
  };
  const onExternalAbort = () => abort.abort();
  if (externalSignal) {
    if (externalSignal.aborted) abort.abort();
    else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }
  const detachExternal = () => {
    if (externalSignal)
      externalSignal.removeEventListener("abort", onExternalAbort);
  };

  let outcome = false;
  try {
    try {
      handle = await queue.acquire({
        branch,
        base,
        worktree,
        command: "gate",
        token: queueToken,
        signal: abort.signal,
      });
    } catch (err) {
      detachSignals();
      detachExternal();
      if (err.code === "QUEUE_ABORTED") {
        const aborted = new Error("Interrupted while waiting for the gate queue.");
        aborted.exitCode = exitForSignal(interruptedSignal);
        throw aborted;
      }
      error(err.message);
      return false;
    }

    const steps = stepsFor(worktree, base);
    if (passed(worktree, steps)) {
      log("gate: already passed on this HEAD.");
      outcome = true;
    } else {
      const result = run(worktree, {
        log,
        steps,
        tier: tierFor(worktree, base),
        run: (script, out) =>
          spawnSync("npm", ["run", script], {
            cwd: worktree,
            stdio: ["ignore", out, out],
            shell: process.platform === "win32",
          }).status,
      });
      if (!result.ok) {
        error(
          fs
            .readFileSync(result.log, "utf8")
            .split("\n")
            .slice(-40)
            .join("\n"),
        );
        error(
          `gate: npm run ${result.failed} failed. Full log: ${result.log}`,
        );
        outcome = false;
      } else {
        log(
          result.stamped
            ? `gate: passed, HEAD stamped. Log: ${result.log}`
            : `${stampRefusal(worktree)}\nLog: ${result.log}`,
        );
        outcome = true;
      }
    }
  } finally {
    if (handle) {
      try {
        await handle.release();
      } catch (releaseErr) {
        error(`gate-queue: could not release queue: ${releaseErr.message}`);
        outcome = false;
      }
    }
    detachSignals();
    detachExternal();
  }

  if (interruptedSignal) {
    const interrupted = new Error("Interrupted while running the gate.");
    interrupted.exitCode = exitForSignal(interruptedSignal);
    throw interrupted;
  }
  return outcome;
}

module.exports = { gate };

if (require.main === module) {
  const worktree = git(process.cwd(), ["rev-parse", "--show-toplevel"]);
  if (process.argv.includes("--check")) {
    const ok = gatePassed(worktree);
    console.log(
      ok ? "gate: passed on this HEAD." : "gate: not passed on this HEAD.",
    );
    process.exit(ok ? 0 : 1);
  }
  gate(worktree).then(
    (ok) => process.exit(ok ? 0 : 1),
    (err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(err && err.exitCode ? err.exitCode : 1);
    },
  );
}
