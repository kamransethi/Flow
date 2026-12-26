#!/usr/bin/env node
/**
 * Starts the next pending refactor wave (ADR 0019): marks it running in
 * harness/config/waves.json on develop, creates its feature worktree through
 * harness/bin/start-feature.js, and launches a detached fresh `opencode run`
 * there. Progress and chain control stay in the manifest and wave:finish;
 * this command never merges or selects a wave out of order.
 *
 *   node harness/bin/chain-next.js [--dry-run] [--only <wave-id>]
 *                                  [--max-waves <n>] [--no-install]
 */
"use strict";

const queue = require("../lib/waveQueue");
const { pushBranch } = require("../lib/gitPush");
const {
  mainCheckout,
  withLifecycleQueue,
  runNext,
} = require("../lib/waveRunner");

function parseMaxWaves(value, label = "--max-waves") {
  if (!/^[1-9]\d*$/.test(String(value ?? "").trim())) {
    throw new Error(`${label} must be a positive integer.`);
  }
  return Number(value);
}

function parseArgs(args) {
  const opts = {
    dryRun: false,
    only: null,
    maxWaves: null,
    noInstall: false,
    help: false,
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--no-install") opts.noInstall = true;
    else if (arg === "--only" || arg === "--max-waves") {
      const value = args[++i];
      if (!value || value.startsWith("--")) {
        throw new Error(`${arg} needs a value.`);
      }
      if (arg === "--only") opts.only = value;
      else opts.maxWaves = parseMaxWaves(value);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return opts;
}

const USAGE =
  "Usage: node harness/bin/chain-next.js [--dry-run] [--only <wave-id>] [--max-waves <n>] [--no-install]";

function resolveMain(start = process.cwd()) {
  try {
    return mainCheckout(start);
  } catch {
    throw new Error(
      "Not inside a git checkout. Run the wave chain from the main Flow checkout on develop.",
    );
  }
}

async function runChainNext(mainDir, opts, deps = {}) {
  const lock = deps.withQueueLock || withLifecycleQueue;
  const next = deps.runNext || runNext;
  const push = deps.push || pushBranch;
  const baseOf =
    deps.baseOf || ((dir) => queue.readManifest(dir).base || "develop");
  return lock(
    mainDir,
    {
      branch: "wave:next",
      base: "develop",
      worktree: mainDir,
      command: "wave:next",
    },
    async () => {
      await next({
        main: mainDir,
        dryRun: opts.dryRun,
        only: opts.only,
        maxWaves: opts.maxWaves,
        noInstall: opts.noInstall,
      });
      if (!opts.dryRun) {
        const base = baseOf(mainDir);
        push(mainDir, base);
        console.log(`Pushed ${base} to origin.`);
      }
      return 0;
    },
  );
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(USAGE);
    return 0;
  }
  const mainDir = resolveMain();
  return runChainNext(mainDir, opts);
}

module.exports = { parseArgs, resolveMain, runChainNext, USAGE };

if (require.main === module) {
  main().then(
    (code) => process.exit(code),
    (err) => {
      console.error(`wave:next: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    },
  );
}
