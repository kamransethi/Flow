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

const CHUNK_CHARS = 20000;

function chunkSuites(suites) {
  const chunks = [];
  let current = [];
  let length = 0;
  for (const suite of suites) {
    const add = suite.length + 1;
    if (current.length > 0 && length + add > CHUNK_CHARS) {
      chunks.push(current);
      current = [];
      length = 0;
    }
    current.push(suite);
    length += add;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

function runChunk(root, jestBin, chunk) {
  const outputFile = path.join(
    os.tmpdir(),
    `flow-gate-shard-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.json`,
  );
  const args = [
    jestBin,
    "--json",
    `--outputFile=${outputFile}`,
    "--runTestsByPath",
    ...chunk,
  ];
  let result;
  try {
    result = spawnSync(process.execPath, args, {
      cwd: root,
      stdio: ["ignore", 2, 2],
      env: { ...process.env, FORCE_COLOR: "0" },
    });
  } catch (err) {
    return { exitCode: 1, error: err.message };
  }
  let report = null;
  let error;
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
        success: Boolean(parsed.success),
      };
    } else {
      error = "Jest did not write a JSON report";
    }
  } catch (err) {
    error = `could not read Jest JSON report: ${err.message}`;
  } finally {
    try {
      fs.rmSync(outputFile, { force: true });
    } catch {
      // ignore cleanup failure
    }
  }
  const exitCode = result.error || result.status === null ? 1 : result.status;
  if (result.error) error = result.error.message;
  return { exitCode, report, error };
}

function runJest(root, selected) {
  const started = Date.now();
  const jestBin = require.resolve("jest/bin/jest");
  const total = {
    numTotalTestSuites: 0,
    numPassedTestSuites: 0,
    numFailedTestSuites: 0,
    numTotalTests: 0,
    numPassedTests: 0,
    numFailedTests: 0,
    success: true,
  };
  let exitCode = 0;
  let error;
  for (const chunk of chunkSuites(selected)) {
    const part = runChunk(root, jestBin, chunk);
    if (part.report) {
      for (const key of Object.keys(total)) {
        if (key === "success") continue;
        total[key] += part.report[key];
      }
      total.success = total.success && part.report.success;
    }
    if (part.error) error = part.error;
    if (part.exitCode !== 0) {
      exitCode = part.exitCode;
      total.success = false;
      break;
    }
  }
  return {
    exitCode,
    durationMs: Date.now() - started,
    jest: total,
    ...(error ? { error } : {}),
  };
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
    run = runJest(root, selected);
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
