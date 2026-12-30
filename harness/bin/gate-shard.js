#!/usr/bin/env node
/**
 * Runs one deterministic shard of the Jest suites.
 *
 *   node harness/bin/gate-shard.js --shard i/n
 *
 * Prints a JSON summary to stdout (Jest output goes to stderr) and exits with
 * Jest's status, or 2 for invalid arguments.
 */
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { git } = require("../lib/worktreeCleanup");
const { loadManifest } = require("../lib/validation");
const { discoverSuites } = require("../lib/affectedTests");
const { parseShard, suitesForShard } = require("../lib/gateShard");

function runJest(root, suites, selected) {
  const outputFile = path.join(
    os.tmpdir(),
    `flow-gate-shard-${process.pid}-${Date.now()}.json`,
  );
  const jestBin = require.resolve("jest/bin/jest");
  const args = [jestBin, "--json", `--outputFile=${outputFile}`];
  if (!(suites.length > 0 && selected.length === suites.length)) {
    args.push("--runTestsByPath", ...selected);
  }
  const started = Date.now();
  let result;
  try {
    result = spawnSync(process.execPath, args, {
      cwd: root,
      stdio: ["ignore", 2, 2],
      env: { ...process.env, FORCE_COLOR: "0" },
    });
  } catch (err) {
    try {
      fs.rmSync(outputFile, { force: true });
    } catch {
      // ignore cleanup failure
    }
    return {
      exitCode: 1,
      error: err.message,
      durationMs: Date.now() - started,
    };
  }
  let report = null;
  try {
    if (fs.existsSync(outputFile)) {
      const parsed = JSON.parse(fs.readFileSync(outputFile, "utf8"));
      report = {
        numTotalTestSuites: parsed.numTotalTestSuites,
        numPassedTestSuites: parsed.numPassedTestSuites,
        numFailedTestSuites: parsed.numFailedTestSuites,
        numTotalTests: parsed.numTotalTests,
        numPassedTests: parsed.numPassedTests,
        numFailedTests: parsed.numFailedTests,
        success: parsed.success,
      };
    }
  } catch (err) {
    report = { error: `could not read Jest JSON report: ${err.message}` };
  } finally {
    try {
      fs.rmSync(outputFile, { force: true });
    } catch {
      // ignore cleanup failure
    }
  }
  const exitCode = result.error || result.status === null ? 1 : result.status;
  const summary = { exitCode, durationMs: Date.now() - started };
  if (report) summary.jest = report;
  if (result.error) summary.error = result.error.message;
  return summary;
}

function main(argv = process.argv.slice(2)) {
  let shard;
  try {
    let value = null;
    for (let i = 0; i < argv.length; i++) {
      if (argv[i] === "--shard") value = argv[++i];
      else if (argv[i].startsWith("--shard="))
        value = argv[i].slice("--shard=".length);
      else throw new Error(`unknown option: ${argv[i]}`);
    }
    if (!value)
      throw new Error("usage: node harness/bin/gate-shard.js --shard i/n");
    shard = parseShard(value);
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
  let root;
  try {
    root = git(process.cwd(), ["rev-parse", "--show-toplevel"]);
  } catch (err) {
    console.error(`Not inside a git checkout: ${err.message}`);
    process.exit(1);
  }
  let manifestPath = path.join(root, "harness", "config", "validation.json");
  if (!fs.existsSync(manifestPath)) {
    manifestPath = path.join(__dirname, "..", "config", "validation.json");
  }
  const manifest = loadManifest(manifestPath);
  const suites = discoverSuites(root, manifest.affectedTests).jest;
  const selected = suitesForShard(suites, shard.index, shard.count);
  let run = { exitCode: 0, durationMs: 0 };
  if (selected.length > 0) {
    run = runJest(root, suites, selected);
  }
  const summary = {
    shard: `${shard.index}/${shard.count}`,
    totalSuites: suites.length,
    selectedSuites: selected.length,
    suites: selected,
    exitCode: run.exitCode,
    ok: run.exitCode === 0,
    durationMs: run.durationMs,
    ...(run.jest ? { jest: run.jest } : {}),
    ...(run.error ? { error: run.error } : {}),
  };
  console.log(JSON.stringify(summary, null, 2));
  process.exitCode = summary.exitCode;
}

module.exports = { runJest, main };

if (require.main === module) main();
