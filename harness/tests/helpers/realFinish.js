"use strict";
/**
 * Child wrapper for finish→gate integration: runs the real queued finish CLI
 * without injecting a gate, so the default internal finish→gate token path is
 * exercised against the real queue and fake npm gate steps.
 * Usage: node realFinish.js <branch> <spec> [--base develop]
 */
const { runFinishCli } = require("../../bin/finish-feature.js");

const args = process.argv.slice(2);
const branch = args[0];
const spec = args[1];
let base = "develop";
for (let i = 2; i < args.length; i++) {
  if (args[i] === "--base") base = args[++i];
}

const summary = {
  sessions: 1,
  usd: 1.25,
  tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  activeMinutes: 1,
};

runFinishCli([branch, "--base", base, "--spec", spec, "--no-push"], {
  noSignals: true,
  measure: () => ({ summary, commits: 1 }),
  push: () => {},
}).then(
  (code) => process.exit(code),
  (err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
