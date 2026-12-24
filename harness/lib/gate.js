"use strict";
/**
 *
 * Runs the validation levels required for the branch's changed files quietly
 * into one log file and leaves a stamp in the worktree's own git dir: the HEAD
 * it passed on, per-level results and the platform, while the tree was clean.
 * finish-feature trusts a stamp only for exactly that HEAD and required levels,
 * so a commit after the gate re-runs it and nothing un-gated is merged.
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const { git } = require("./worktreeCleanup");
const { requiredLevels, tierFor: tierForChanges } = require("./validation");

/**
 * The always-on gate levels, in order. Each is `npm run <script>`. The build
 * goes first: some Jest suites read dist/ (the ort wasm, OFK assets), which a
 * fresh worktree does not have yet.
 */
const STEPS = requiredLevels([]);

const STAMP = "flow-gate.json";

function stampPath(worktree) {
  return path.resolve(
    worktree,
    git(worktree, ["rev-parse", "--git-dir"]),
    STAMP,
  );
}

/**
 * Message for a gate that passed on a dirty tree: names the offending
 * `git status --porcelain` entries (up to 10) so the agent removes them.
 */
function stampRefusal(worktree) {
  const dirty = git(worktree, ["status", "--porcelain"])
    .split(/\r?\n/)
    .filter(Boolean)
    .slice(0, 10);
  const head =
    "gate: passed, but the tree has uncommitted changes, so nothing was stamped.";
  return dirty.length === 0
    ? head
    : [head, ...dirty.map((line) => `  ${line}`)].join("\n");
}

/** HEAD when the tree has no tracked or untracked changes, else null. */
function cleanHead(worktree) {
  if (git(worktree, ["status", "--porcelain"]) !== "") return null;
  return git(worktree, ["rev-parse", "HEAD"]);
}

/** Changed files on the branch relative to `base`; [] when the ref is absent. */
function changedFiles(worktree, base = "develop") {
  try {
    return git(worktree, ["diff", "--name-only", `${base}...HEAD`])
      .split(/\r?\n/)
      .filter(Boolean);
  } catch {
    return [];
  }
}

/** Required `npm run` scripts for the worktree's changes against `base`. */
function stepsFor(worktree, base = "develop") {
  return requiredLevels(changedFiles(worktree, base));
}

/** Validation tier for the worktree's changes: "documentation" or "full". */
function tierFor(worktree, base = "develop") {
  return tierForChanges(changedFiles(worktree, base));
}

function stampPasses(stamp, head, required) {
  if (stamp.head !== head || stamp.platform !== process.platform) return false;
  const passed = new Set(
    (stamp.results || []).filter((r) => r.ok).map((r) => r.script),
  );
  return required.every((script) => passed.has(script));
}

/** True when the gate passed every required step on the current clean HEAD. */
function gatePassed(worktree, required = stepsFor(worktree)) {
  const head = cleanHead(worktree);
  if (!head) return false;
  try {
    const stamp = JSON.parse(fs.readFileSync(stampPath(worktree), "utf8"));
    return stampPasses(stamp, head, required);
  } catch {
    return false;
  }
}

/** Where step output goes: the agent job's tmp when there is one, else the OS tmp. */
function logFile(worktree) {
  const dir = process.env.FLOW_JOB_DIR
    ? path.join(process.env.FLOW_JOB_DIR, "tmp")
    : os.tmpdir();
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `flow-gate-${path.basename(worktree)}.log`);
}

/**
 * Runs the gate in `worktree`. `run(script, out)` runs `npm run <script>` with
 * stdout/stderr on the file descriptor `out` and returns its exit status.
 * Returns { ok, log, failed, results } and stamps HEAD on success.
 */
function runGate(
  worktree,
  { run, log = () => {}, steps = stepsFor(worktree), tier = tierFor(worktree) },
) {
  const head = cleanHead(worktree);
  const file = logFile(worktree);
  const out = fs.openSync(file, "w");
  const results = [];
  let failed = null;
  try {
    for (const step of steps) {
      log(`gate: npm run ${step}`);
      const started = Date.now();
      const ok = run(step, out) === 0;
      const ms = Date.now() - started;
      results.push({ script: step, ok, ms });
      log(
        `gate: ${ok ? "passed" : "failed"} ${step} (${(ms / 1000).toFixed(1)}s)`,
      );
      if (!ok) {
        failed = step;
        break;
      }
    }
  } finally {
    fs.closeSync(out);
  }
  if (!failed && head) {
    fs.writeFileSync(
      stampPath(worktree),
      JSON.stringify({
        head,
        tier,
        steps: results.map((r) => r.script),
        results,
        platform: process.platform,
        at: new Date().toISOString(),
      }),
    );
  }
  return { ok: failed === null, log: file, failed, stamped: !failed && !!head, results };
}

module.exports = {
  STEPS,
  changedFiles,
  stepsFor,
  tierFor,
  gatePassed,
  runGate,
  stampPath,
  stampRefusal,
};
