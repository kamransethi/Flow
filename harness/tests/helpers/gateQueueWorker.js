"use strict";
/**
 * Child worker for real-process gate-queue tests: runs the real gate() entry
 * point with injected fake validation steps and the real lifecycle queue.
 * Usage: node gateQueueWorker.js <worktree> <id> <eventsFile> <holdMs>
 *   [--fail] [--not-stamped] [--token <token>] [--branch <branch>]
 *   [--passed] [--base <base>]
 */
const fs = require("fs");
const path = require("path");
const { gate } = require("../../bin/gate.js");

function sleepSync(ms) {
  if (ms > 0)
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

const args = process.argv.slice(2);
const [worktree, id, eventsFile, holdRaw] = args;
let fail = false;
let token;
let branch;
let base = "develop";
let alreadyPassed = false;
let emitSignal = null;
let emitAfterMs = 400;
let emitSignalFile = null;
let signalInStep = null;
let releaseFile = null;
for (let i = 4; i < args.length; i++) {
  if (args[i] === "--fail") fail = true;
  else if (args[i] === "--passed") alreadyPassed = true;
  else if (args[i] === "--token") token = args[++i];
  else if (args[i] === "--branch") branch = args[++i];
  else if (args[i] === "--base") base = args[++i];
  else if (args[i] === "--emit-signal") emitSignal = args[++i];
  else if (args[i] === "--emit-after") emitAfterMs = Number(args[++i]);
  else if (args[i] === "--emit-signal-file") emitSignalFile = args[++i];
  else if (args[i] === "--signal-in-step") signalInStep = args[++i];
  else if (args[i] === "--release-file") releaseFile = args[++i];
}
const holdMs = Number(holdRaw || 0);

function event(type, extra = {}) {
  if (!eventsFile) return;
  fs.mkdirSync(path.dirname(eventsFile), { recursive: true });
  fs.appendFileSync(
    eventsFile,
    `${JSON.stringify({
      type,
      id,
      pid: process.pid,
      at: Date.now(),
      ...extra,
    })}\n`,
  );
}

if (emitSignal && emitSignalFile) {
  const timer = setInterval(() => {
    if (!fs.existsSync(emitSignalFile)) return;
    clearInterval(timer);
    process.emit(emitSignal);
  }, 20);
} else if (emitSignal) {
  setTimeout(() => process.emit(emitSignal), emitAfterMs);
}

gate(worktree, {
  base,
  branch,
  queueToken: token,
  noSignals: !emitSignal && !signalInStep,
  log: (line) => {
    console.log(line);
    if (line.startsWith("gate-queue:")) event("queue-log", { line });
  },
  error: (line) => console.error(line),
  gatePassed: alreadyPassed ? () => true : () => false,
  runGate: (wt, opts) => {
    event("step-start");
    opts.log("gate: npm run fake");
    if (signalInStep) process.emit(signalInStep);
    if (releaseFile) {
      const deadline = Date.now() + 20000;
      while (!fs.existsSync(releaseFile) && Date.now() < deadline) sleepSync(20);
    }
    sleepSync(holdMs);
    event("step-end");
    const logFile = path.join(
      path.dirname(eventsFile || path.join(wt, "events.log")),
      `${id}.log`,
    );
    fs.writeFileSync(logFile, fail ? "fake step failure\n" : "fake step ok\n");
    return {
      ok: !fail,
      failed: fail ? "fake" : null,
      log: logFile,
      stamped: !fail,
      results: [{ script: "fake", ok: !fail, ms: holdMs }],
    };
  },
}).then(
  (ok) => {
    process.exit(ok ? 0 : 1);
  },
  (err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(err && err.exitCode ? err.exitCode : 1);
  },
);
