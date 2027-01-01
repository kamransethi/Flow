"use strict";
/**
 * harness/lib/waveRunner.js — run one wave of the queue in its own worktree
 * and OpenCode session (ADR 0019).
 *
 * runNext   marks the next wave running, creates its feature worktree from
 *           develop, and launches a detached `opencode run` in it.
 * runFinish runs the normal finish-feature lifecycle for a wave, records the
 *           outcome in the manifest, and on success calls runNext so the next
 *           wave starts in a fresh session.
 *
 * Success is the wrapper's exit code, never an agent's self-report: the wave
 * only becomes done when finish-feature (gate, merge, tests on develop) exits
 * zero. A failure marks the wave failed and stops the chain.
 */

const fs = require("fs");
const path = require("path");
const { spawn, spawnSync } = require("child_process");
const { git } = require("./worktreeCleanup");
const queue = require("./waveQueue");
const { createLifecycleQueue, resolveQueueDir } = require("./lifecycleQueue");
const { checkReviewerModels } = require("./reviewerModel");

function errorText(err) {
  return err instanceof Error ? err.message : String(err);
}

/** The wave chain commits manifest changes on its base branch in the main checkout. */
function assertBaseCheckout(main, base) {
  const branch = git(main, ["branch", "--show-current"]);
  if (branch !== base) {
    throw new Error(
      `The main checkout ${main} is on "${branch || "(detached)"}", not "${base}". Switch it to ${base} before running the wave chain.`,
    );
  }
}

/** The main checkout for a path inside the repo or one of its worktrees. */
function mainCheckout(start) {
  return path.resolve(
    git(start, [
      "rev-parse",
      "--path-format=absolute",
      "--git-common-dir",
    ]).replace(/[\\/]\.git$/, ""),
  );
}

function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return Boolean(err) && err.code === "EPERM";
  }
}

/** One lifecycle command at a time through the shared FIFO finish queue. */
async function withLifecycleQueue(
  main,
  {
    branch = "wave-chain",
    base = "develop",
    worktree = main,
    command = "wave:finish",
  } = {},
  fn,
) {
  const lifecycle = createLifecycleQueue({
    queueDir: resolveQueueDir(main),
    log: (line) => console.log(`finish-queue: ${line}`),
  });
  const abort = new AbortController();
  let handle = null;
  const onSignal = () => {
    if (!handle) abort.abort();
  };
  const onSigint = () => onSignal();
  const onSigterm = () => onSignal();
  process.on("SIGINT", onSigint);
  process.on("SIGTERM", onSigterm);
  try {
    handle = await lifecycle.acquire({
      branch,
      base,
      worktree,
      command,
      signal: abort.signal,
    });
    return await fn(handle.token);
  } finally {
    if (handle) await handle.release();
    process.off("SIGINT", onSigint);
    process.off("SIGTERM", onSigterm);
  }
}

/** Locate the OpenCode CLI; FLOW_OPENCODE_BIN overrides, Windows npm global is checked. */
function findOpencode({
  env = process.env,
  platform = process.platform,
  existsSync = fs.existsSync,
} = {}) {
  if (env.FLOW_OPENCODE_BIN && env.FLOW_OPENCODE_BIN.trim())
    return env.FLOW_OPENCODE_BIN.trim();
  const dirs = [];
  if (platform === "win32" && env.APPDATA) {
    dirs.push(
      path.join(env.APPDATA, "npm", "node_modules", "@opencode", "cli", "bin"),
    );
  }
  const pathEnv = env.PATH || env.Path || "";
  dirs.push(...pathEnv.split(path.delimiter).filter(Boolean));
  const names = platform === "win32" ? ["opencode.exe"] : ["opencode"];
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = path.join(dir, name);
      if (existsSync(candidate)) return candidate;
    }
  }
  throw new Error(
    "OpenCode CLI not found. Install OpenCode or set FLOW_OPENCODE_BIN to its executable.",
  );
}

function defaultStartFeature(main, wave, base, { noInstall = false } = {}) {
  const script = path.join(__dirname, "..", "bin", "start-feature.js");
  const args = [script, wave.name, "--branch", wave.branch, "--base", base];
  // Record the wave's spec on the worktree so feature:finish writes its cost
  // row to that spec (ADR 0029).
  args.push(
    "--spec",
    path.posix.dirname(String(wave.spec).replace(/\\/g, "/")),
  );
  // Wave worktrees reuse the main checkout's node_modules (start-feature links
  // it) instead of running npm ci per wave; fall back to installing when the
  // main checkout has none.
  args.push("--reuse-deps");
  if (noInstall) args.push("--no-install");
  const result = spawnSync(process.execPath, args, {
    cwd: main,
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`start-feature exited with code ${result.status}`);
}

function commitManifest(main, message) {
  if (git(main, ["status", "--porcelain", "--", queue.MANIFEST_FILE]) === "")
    return false;
  git(main, ["add", "--", queue.MANIFEST_FILE]);
  try {
    git(main, ["commit", "-q", "-m", message, "--", queue.MANIFEST_FILE]);
  } catch (err) {
    // A rejected hook must not leave the manifest staged on the base, and it
    // must stop the chain instead of being swallowed (spec 209).
    let unstaged = false;
    try {
      git(main, ["reset", "-q", "--", queue.MANIFEST_FILE]);
      unstaged = true;
    } catch {
      // Reported in the remediation below.
    }
    const detail = String(err.stderr || err.message || err).trim();
    const rejection = detail
      ? ` (pre-commit rejected it:\n${detail})`
      : " (pre-commit rejected it)";
    const state = unstaged
      ? "The manifest change is unstaged on disk"
      : `The manifest change is still staged; run "git reset -q -- ${queue.MANIFEST_FILE}"`;
    throw new Error(
      `could not commit ${queue.MANIFEST_FILE}${rejection}\n${state}; fix the hook failure, commit ${queue.MANIFEST_FILE} yourself, then re-run.`,
    );
  }
  return true;
}

function spawnOpencode(opencodeBin, args, { cwd, logFile, env }) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    const out = fs.openSync(logFile, "a");
    let child;
    try {
      child = spawn(opencodeBin, args, {
        cwd,
        env: { ...process.env, ...env },
        detached: true,
        stdio: ["ignore", out, out],
        windowsHide: true,
      });
    } catch (err) {
      fs.closeSync(out);
      reject(err);
      return;
    }
    let settled = false;
    child.once("error", (err) => {
      if (settled) return;
      settled = true;
      fs.closeSync(out);
      reject(err);
    });
    child.once("spawn", () => {
      if (settled) return;
      settled = true;
      fs.closeSync(out);
      child.unref();
      resolve(child.pid);
    });
  });
}

function defaultFinish(main, wave, queueToken, base = "develop") {
  const script = path.join(__dirname, "..", "bin", "finish-feature.js");
  const result = spawnSync(
    process.execPath,
    [script, wave.branch, "--base", base, "--no-push"],
    {
      cwd: main,
      stdio: "inherit",
      env: queueToken
        ? { ...process.env, FLOW_LIFECYCLE_QUEUE_TOKEN: queueToken }
        : process.env,
    },
  );
  if (result.error) {
    console.error(
      `waves: could not run finish-feature: ${result.error.message}`,
    );
    return 1;
  }
  return result.status === null ? 1 : result.status;
}

function markFailed(
  main,
  manifest,
  wave,
  { startedAt, log, stage, error, at, commit },
) {
  queue.setWaveStatus(wave, "failed", {
    startedAt,
    log,
    failedAt: at,
    failedStage: stage,
    error,
  });
  queue.writeManifest(main, manifest);
  try {
    commit(main, `chore(waves): fail ${wave.id}`);
  } catch (err) {
    // Never mask the original failure with the manifest-commit failure.
    console.error(
      `waves: the failure status is written to ${queue.MANIFEST_FILE} but not committed: ${errorText(err)}`,
    );
  }
}

/**
 * Start the next pending wave. `deps` injects the side effects for tests:
 * { log, commitManifest, startFeature, spawnOpencode, findOpencode }.
 */
async function runNext({
  main,
  dryRun = false,
  maxWaves = null,
  only = null,
  noInstall = false,
  deps = {},
  now = () => new Date().toISOString(),
}) {
  const log = deps.log || ((line) => console.log(line));
  const commit = deps.commitManifest || commitManifest;
  const startFeature = deps.startFeature || defaultStartFeature;
  const launch = deps.spawnOpencode || spawnOpencode;
  const locate = deps.findOpencode || (() => findOpencode());
  const manifest = queue.readManifest(main);
  const base = manifest.base || "develop";
  if (only) queue.findWave(manifest, only);

  if (maxWaves !== null && maxWaves !== undefined) {
    if (!Number.isInteger(maxWaves) || maxWaves < 1)
      throw new Error("--max-waves must be a positive integer.");
    if (queue.doneCount(manifest) >= maxWaves) {
      log(
        `waves: ${queue.doneCount(manifest)} done; --max-waves ${maxWaves} reached, not starting another.`,
      );
      return { launched: false, reason: "max-waves" };
    }
  }

  const wave = queue.nextWave(manifest);
  if (!wave) {
    log("waves: no pending waves.");
    return { launched: false, complete: true };
  }
  if (only && wave.id !== only) {
    throw new Error(
      `The next wave is ${wave.id}, not ${only}; the queue runs in order.`,
    );
  }
  for (const key of ["spec", "plan"]) {
    if (!fs.existsSync(path.join(main, wave[key])))
      throw new Error(`${wave.id}: ${wave[key]} does not exist in ${main}.`);
  }

  const opencodeArgs = queue.buildOpencodeArgs(manifest, wave);
  const worktree = queue.worktreePath(main, wave);
  if (dryRun) {
    let bin = "opencode";
    try {
      bin = locate();
    } catch (err) {
      bin = `(not found: ${errorText(err)})`;
    }
    log(`waves: dry run — next is ${wave.id} (${wave.title})`);
    log(`  branch: ${wave.branch} (from ${base})`);
    log(`  worktree: ${worktree}`);
    log(`  plan: ${wave.plan}`);
    log(`  command: ${bin} ${opencodeArgs.join(" ")}`);
    return {
      launched: false,
      dryRun: true,
      wave,
      worktree,
      args: opencodeArgs,
    };
  }

  const checkModels =
    deps.checkReviewerModels || ((dir) => checkReviewerModels(dir));
  const modelResult = checkModels(main);
  if (!modelResult.ok) {
    throw new Error(
      `reviewer model preflight failed: ${modelResult.reason}. Run npm run check:review-model.`,
    );
  }

  const startedAt = now();
  assertBaseCheckout(main, base);
  const logRel = queue.waveLogRel(wave);
  queue.setWaveStatus(wave, "running", { startedAt, log: logRel });
  queue.writeManifest(main, manifest);
  commit(main, `chore(waves): start ${wave.id}`);

  try {
    await startFeature(main, wave, base, { noInstall });
  } catch (err) {
    const message = errorText(err);
    markFailed(main, manifest, wave, {
      startedAt,
      log: logRel,
      stage: "start-feature",
      error: message,
      at: now(),
      commit,
    });
    throw new Error(`${wave.id}: start-feature failed: ${message}`);
  }

  let bin;
  try {
    bin = locate();
  } catch (err) {
    const message = errorText(err);
    markFailed(main, manifest, wave, {
      startedAt,
      log: logRel,
      stage: "launch",
      error: message,
      at: now(),
      commit,
    });
    throw new Error(`${wave.id}: ${message}`);
  }

  const logFile = queue.waveLogPath(main, wave);
  const env = { FLOW_WAVE_ID: wave.id, FLOW_WAVE_REPO: main };
  if (maxWaves !== null && maxWaves !== undefined)
    env.FLOW_WAVE_MAX_WAVES = String(maxWaves);
  try {
    const pid = await launch(bin, opencodeArgs, {
      cwd: worktree,
      logFile,
      env,
    });
    log(
      `waves: started ${wave.id} (${wave.title}) in ${worktree}${pid ? ` — pid ${pid}` : ""}.`,
    );
    log(`  log: ${logFile}`);
    log(`  finish with: npm run wave:finish -- ${wave.id}`);
    return { launched: true, wave, worktree, log: logFile, pid };
  } catch (err) {
    const message = errorText(err);
    markFailed(main, manifest, wave, {
      startedAt,
      log: logRel,
      stage: "launch",
      error: message,
      at: now(),
      commit,
    });
    throw new Error(`${wave.id}: could not start OpenCode: ${message}`);
  }
}

/**
 * Finish `waveId` through the normal feature lifecycle and, on success, start
 * the next wave. `deps.finish` returns the finish-feature exit code (tests).
 */
async function runFinish({
  main,
  waveId,
  autoNext = true,
  maxWaves = null,
  noInstall = false,
  queueToken,
  deps = {},
  now = () => new Date().toISOString(),
}) {
  const log = deps.log || ((line) => console.log(line));
  const commit = deps.commitManifest || commitManifest;
  const finish = deps.finish || defaultFinish;
  const manifest = queue.readManifest(main);
  const base = manifest.base || "develop";
  const wave = queue.findWave(manifest, waveId);
  if (wave.status === "done") {
    log(`waves: ${wave.id} is already done; nothing to finish.`);
    return { ok: true, wave, alreadyDone: true };
  }
  if (wave.status === "pending") {
    throw new Error(
      `${wave.id} has not started yet; run "npm run wave:next" to start it.`,
    );
  }
  assertBaseCheckout(main, manifest.base || "develop");

  const startedAt = wave.startedAt || now();
  const logRel = wave.log || queue.waveLogRel(wave);
  let code = 1;
  try {
    code = await finish(main, wave, queueToken, base);
  } catch (err) {
    log(`waves: finish-feature did not complete: ${errorText(err)}`);
    code = 1;
  }

  if (code !== 0) {
    markFailed(main, manifest, wave, {
      startedAt,
      log: logRel,
      stage: "finish",
      error: `finish-feature exited with code ${code}`,
      at: now(),
      commit,
    });
    log(
      `waves: ${wave.id} failed in finish-feature (exit ${code}). The worktree is kept; fix it and run "npm run wave:finish -- ${wave.id}" again.`,
    );
    return { ok: false, wave, code };
  }

  // Re-read after the merge: the main checkout may have moved, but its manifest
  // status is still ours unless the feature branch touched it (which it must not).
  const after = queue.readManifest(main);
  const doneWave = queue.findWave(after, wave.id);
  queue.setWaveStatus(doneWave, "done", {
    startedAt: doneWave.startedAt || startedAt,
    log: doneWave.log || logRel,
    completedAt: now(),
    commit: git(main, ["rev-parse", "--short", "HEAD"]),
  });
  queue.writeManifest(main, after);
  commit(main, `chore(waves): complete ${wave.id}`);
  log(`waves: ${wave.id} done (${doneWave.commit}).`);

  if (!autoNext) return { ok: true, wave: doneWave, next: null };
  try {
    const next = await runNext({
      main,
      maxWaves,
      noInstall,
      deps,
      now,
    });
    return { ok: true, wave: doneWave, next };
  } catch (err) {
    const message = errorText(err);
    log(
      `waves: ${wave.id} is done, but the next wave was not started: ${message}`,
    );
    return { ok: true, wave: doneWave, next: null, nextError: message };
  }
}

module.exports = {
  mainCheckout,
  isAlive,
  assertBaseCheckout,
  withLifecycleQueue,
  findOpencode,
  defaultStartFeature,
  commitManifest,
  spawnOpencode,
  defaultFinish,
  runNext,
  runFinish,
};
