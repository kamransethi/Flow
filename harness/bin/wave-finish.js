#!/usr/bin/env node
/**
 * Finishes a wave through the normal feature lifecycle (ADR 0019): runs
 * harness/bin/finish-feature.js for the wave's branch (gate, merge into
 * develop, tests, worktree cleanup), marks the wave done in
 * harness/config/waves.json and commits that change on develop. On success,
 * unless --no-next or --max-waves stops it, starts the next wave in a fresh
 * worktree/OpenCode session. On failure marks the wave failed, keeps the
 * worktree, and stops without retrying.
 *
 *   node harness/bin/wave-finish.js [<wave-id>] [--no-next]
 *                                   [--max-waves <n>] [--no-install]
 *
 * The wave id defaults to FLOW_WAVE_ID, then the manifest entry whose branch
 * is checked out in the current worktree. Run it from inside the wave worktree.
 */
"use strict";

const { git } = require("../lib/worktreeCleanup");
const { pushBranch } = require("../lib/gitPush");
const queue = require("../lib/waveQueue");
const {
  mainCheckout,
  withLifecycleQueue,
  runFinish,
} = require("../lib/waveRunner");

const USAGE =
  "Usage: node harness/bin/wave-finish.js [<wave-id>] [--no-next] [--max-waves <n>] [--no-install]";

function parseMaxWaves(value, label = "--max-waves") {
  if (!/^[1-9]\d*$/.test(String(value ?? "").trim())) {
    throw new Error(`${label} must be a positive integer.`);
  }
  return Number(value);
}

function parseArgs(args, env = process.env) {
  const opts = {
    waveId: null,
    autoNext: true,
    maxWaves: null,
    noInstall: false,
    help: false,
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--no-next") opts.autoNext = false;
    else if (arg === "--no-install") opts.noInstall = true;
    else if (arg === "--max-waves") {
      const value = args[++i];
      if (!value || value.startsWith("--")) {
        throw new Error("--max-waves needs a value.");
      }
      opts.maxWaves = parseMaxWaves(value);
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown argument: ${arg}`);
    } else if (opts.waveId) {
      throw new Error(`Unexpected extra wave id: ${arg}`);
    } else {
      opts.waveId = arg;
    }
  }
  if (opts.maxWaves === null && env.FLOW_WAVE_MAX_WAVES) {
    opts.maxWaves = parseMaxWaves(
      env.FLOW_WAVE_MAX_WAVES,
      "FLOW_WAVE_MAX_WAVES",
    );
  }
  return opts;
}

function resolveMain(start = process.cwd()) {
  try {
    return mainCheckout(start);
  } catch {
    throw new Error(
      "Not inside a git checkout. Run wave:finish from the wave's worktree (or pass its id from the main checkout).",
    );
  }
}

/** Resolve the wave id from the argument, env, then the checked-out branch. */
function resolveWaveId(
  main,
  explicitId,
  env = process.env,
  cwd = process.cwd(),
) {
  if (explicitId) return explicitId;
  if (env.FLOW_WAVE_ID) return env.FLOW_WAVE_ID;
  const manifest = queue.readManifest(main);
  const branch = git(cwd, ["branch", "--show-current"]);
  if (!branch) {
    throw new Error(
      "Detached HEAD: pass the wave id, e.g. npm run wave:finish -- wave-0.",
    );
  }
  return queue.waveByBranch(manifest, branch).id;
}

async function runWaveFinish(mainDir, opts, deps = {}) {
  const lock = deps.withQueueLock || withLifecycleQueue;
  const finish = deps.runFinish || runFinish;
  const push = deps.push || pushBranch;
  const baseOf =
    deps.baseOf || ((dir) => queue.readManifest(dir).base || "develop");
  const resolveId =
    deps.resolveWaveId ||
    (() =>
      resolveWaveId(
        mainDir,
        opts.waveId,
        process.env,
        deps.cwd || process.cwd(),
      ));
  const waveId = resolveId();
  let branch = waveId;
  let base = "develop";
  try {
    const manifest = queue.readManifest(mainDir);
    branch = queue.findWave(manifest, waveId).branch;
    base = manifest.base || "develop";
  } catch {
    // Injected test runs may not have a real checkout on disk.
  }
  return lock(
    mainDir,
    {
      branch,
      base,
      worktree: deps.worktree || mainDir,
      command: "wave:finish",
    },
    async (queueToken) => {
      const result = await finish({
        main: mainDir,
        waveId,
        autoNext: opts.autoNext,
        maxWaves: opts.maxWaves,
        noInstall: opts.noInstall,
        queueToken,
      });
      if (!result.ok) return 1;
      const pushBase = baseOf(mainDir);
      try {
        push(mainDir, pushBase);
        console.log(`Pushed ${pushBase} to origin.`);
      } catch (err) {
        console.error(`wave:finish: push failed: ${err.message}`);
        return 1;
      }
      return result.nextError ? 1 : 0;
    },
  );
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(USAGE);
    return 0;
  }
  const cwd = process.cwd();
  const mainDir = resolveMain(cwd);
  return runWaveFinish(mainDir, opts, { cwd });
}

module.exports = {
  parseArgs,
  resolveMain,
  resolveWaveId,
  runWaveFinish,
  USAGE,
};

if (require.main === module) {
  main().then(
    (code) => process.exit(code),
    (err) => {
      console.error(`wave:finish: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    },
  );
}
