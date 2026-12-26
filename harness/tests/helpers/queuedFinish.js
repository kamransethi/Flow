"use strict";
/**
 * Child wrapper for finish-queue integration tests: runs the real queued
 * finish CLI with a slow fake gate/tests/push, recording stage events.
 * Usage: node queuedFinish.js <branch> <eventsFile> [--base develop]
 *   [--spec specs/001-demo] [--gate-delay ms] [--gate-fail] [--test-fail]
 *   [--push-fail] [--no-push] [--test-delay ms]
 */
const fs = require("fs");
const path = require("path");
const { runFinishCli } = require("../../bin/finish-feature.js");

function sleepSync(ms) {
  if (ms > 0)
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function parseArgs(args) {
  const opts = {
    branch: null,
    eventsFile: null,
    base: "develop",
    spec: "specs/001-demo",
    gateDelay: 0,
    testDelay: 0,
    gateFail: false,
    testFail: false,
    pushFail: false,
    noPush: false,
    cleanupFail: false,
  };
  const extra = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--base") opts.base = args[++i];
    else if (arg === "--spec") opts.spec = args[++i];
    else if (arg === "--gate-delay") opts.gateDelay = Number(args[++i]);
    else if (arg === "--test-delay") opts.testDelay = Number(args[++i]);
    else if (arg === "--gate-fail") opts.gateFail = true;
    else if (arg === "--test-fail") opts.testFail = true;
    else if (arg === "--push-fail") opts.pushFail = true;
    else if (arg === "--cleanup-fail") opts.cleanupFail = true;
    else if (arg === "--no-push") opts.noPush = true;
    else if (!arg.startsWith("--") && !opts.branch) opts.branch = arg;
    else if (!arg.startsWith("--") && !opts.eventsFile)
      opts.eventsFile = arg;
    else extra.push(arg);
  }
  return { opts, extra };
}

const { opts } = parseArgs(process.argv.slice(2));

function event(type, extra = {}) {
  if (!opts.eventsFile) return;
  fs.mkdirSync(path.dirname(opts.eventsFile), { recursive: true });
  fs.appendFileSync(
    opts.eventsFile,
    `${JSON.stringify({
      type,
      branch: opts.branch,
      pid: process.pid,
      at: Date.now(),
      ...extra,
    })}\n`,
  );
}

const summary = {
  sessions: 1,
  usd: 1.25,
  tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  activeMinutes: 1,
};

const cliArgs = [opts.branch, "--base", opts.base, "--spec", opts.spec];
if (opts.noPush) cliArgs.push("--no-push");

runFinishCli(cliArgs, {
  noSignals: true,
  ...(opts.cleanupFail
    ? {
        finishFeature: () => {
          throw new Error("cleanup failed by test");
        },
      }
    : {}),
  gate: () => {
    event("gate-start");
    sleepSync(opts.gateDelay);
    event("gate-end");
    return !opts.gateFail;
  },
  measure: () => ({ summary, commits: 1 }),
  runTests: () => {
    event("test-start");
    sleepSync(opts.testDelay);
    event("test-end");
    return !opts.testFail;
  },
  push: (main, base) => {
    event("push", { base });
    if (opts.pushFail) throw new Error("push rejected by test");
  },
}).then(
  (code) => process.exit(code),
  (err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
