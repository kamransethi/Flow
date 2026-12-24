#!/usr/bin/env node
/**
 *
 *   node harness/bin/gate.js            run it (npm run gate)
 *   node harness/bin/gate.js --check    exit 0 when HEAD already passed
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
const { git } = require("../lib/worktreeCleanup");

function gate(
  worktree,
  {
    base = "develop",
    log = (line) => console.log(line),
    gatePassed: passed = gatePassed,
    runGate: run = runGate,
  } = {},
) {
  const steps = stepsFor(worktree, base);
  if (passed(worktree, steps)) {
    log("gate: already passed on this HEAD.");
    return true;
  }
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
    console.error(
      fs.readFileSync(result.log, "utf8").split("\n").slice(-40).join("\n"),
    );
    console.error(
      `gate: npm run ${result.failed} failed. Full log: ${result.log}`,
    );
    return false;
  }
  log(
    result.stamped
      ? `gate: passed, HEAD stamped. Log: ${result.log}`
      : `${stampRefusal(worktree)}\nLog: ${result.log}`,
  );
  return true;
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
  process.exit(gate(worktree) ? 0 : 1);
}
