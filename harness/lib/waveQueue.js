"use strict";
/**
 * harness/lib/waveQueue.js — the file-backed wave queue for chained refactor
 * sessions (ADR 0019): reads and validates harness/config/waves.json, picks
 * the one next wave, and builds the OpenCode invocation for it.
 *
 * Status machine per wave: pending -> running -> done | failed. The queue runs
 * strictly in order; a running or failed wave before a pending one blocks it.
 */

const fs = require("fs");
const path = require("path");

const MANIFEST_FILE = "harness/config/waves.json";
const STATUSES = ["pending", "running", "done", "failed"];
const ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const WORKTREE_NAME_RE = /^[A-Za-z0-9._-]+$/;
const BRANCH_RE = /^[A-Za-z0-9._/-]+$/;
const TASK_ID_RE = /^T\d+$/;
const RUNTIME_FIELDS = [
  "startedAt",
  "completedAt",
  "failedAt",
  "failedStage",
  "error",
  "commit",
  "log",
];

function fail(file, message) {
  throw new Error(`${file}: ${message}`);
}

function validateManifest(data, file = MANIFEST_FILE) {
  if (!data || typeof data !== "object" || Array.isArray(data))
    fail(file, "must be a JSON object");
  if (!Array.isArray(data.waves)) fail(file, "`waves` must be an array");
  if (
    data.base !== undefined &&
    (typeof data.base !== "string" || !data.base.trim())
  )
    fail(file, "`base` must be a non-empty string when set");
  if (
    data.agent !== undefined &&
    (typeof data.agent !== "string" || !data.agent.trim())
  )
    fail(file, "`agent` must be a non-empty string when set");
  if (
    data.model !== undefined &&
    data.model !== null &&
    (typeof data.model !== "string" || !data.model.trim())
  )
    fail(file, "`model` must be a non-empty string or null");

  const seen = { id: new Set(), name: new Set(), branch: new Set() };
  data.waves.forEach((wave, index) => {
    const at = `waves[${index}]`;
    if (!wave || typeof wave !== "object" || Array.isArray(wave))
      fail(file, `${at} must be an object`);
    for (const key of ["id", "title", "name", "branch", "spec", "plan"]) {
      if (typeof wave[key] !== "string" || wave[key].trim() === "")
        fail(file, `${at}.${key} must be a non-empty string`);
    }
    if (!ID_RE.test(wave.id))
      fail(
        file,
        `${at}.id "${wave.id}" must be lowercase letters, digits and "-"`,
      );
    if (!WORKTREE_NAME_RE.test(wave.name))
      fail(file, `${at}.name "${wave.name}" is not a safe worktree name`);
    if (
      !BRANCH_RE.test(wave.branch) ||
      wave.branch.includes("..") ||
      wave.branch.startsWith("/") ||
      wave.branch.endsWith("/") ||
      wave.branch.includes("//")
    )
      fail(file, `${at}.branch "${wave.branch}" is not a safe branch name`);
    for (const key of ["spec", "plan"]) {
      if (
        path.isAbsolute(wave[key]) ||
        /^[A-Za-z]:[\\/]/.test(wave[key]) ||
        wave[key].includes("..")
      )
        fail(file, `${at}.${key} must be a repo-relative path`);
    }
    if (!STATUSES.includes(wave.status))
      fail(
        file,
        `${at}.status "${wave.status}" is not one of: ${STATUSES.join(", ")}`,
      );
    if (
      wave.model !== undefined &&
      wave.model !== null &&
      (typeof wave.model !== "string" || !wave.model.trim())
    )
      fail(file, `${at}.model must be a non-empty string or null`);
    if (wave.tasks !== undefined) {
      if (!Array.isArray(wave.tasks) || wave.tasks.length === 0)
        fail(file, `${at}.tasks must be a non-empty array of task ids`);
      const seenTasks = new Set();
      for (const task of wave.tasks) {
        if (typeof task !== "string" || !TASK_ID_RE.test(task))
          fail(file, `${at}.tasks entry "${task}" must match T\\d+`);
        if (seenTasks.has(task))
          fail(file, `${at}.tasks has duplicate task "${task}"`);
        seenTasks.add(task);
      }
    }
    for (const key of ["id", "name", "branch"]) {
      if (seen[key].has(wave[key]))
        fail(file, `duplicate wave ${key} "${wave[key]}"`);
      seen[key].add(wave[key]);
    }
  });
  return data;
}

function parseManifest(text, file = MANIFEST_FILE) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    fail(file, `is not valid JSON: ${err.message}`);
  }
  return validateManifest(data, file);
}

function manifestPath(repo) {
  return path.join(repo, MANIFEST_FILE);
}

function readManifest(repo) {
  const file = manifestPath(repo);
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (err) {
    throw new Error(`Cannot read ${MANIFEST_FILE} in ${repo}: ${err.message}`);
  }
  return parseManifest(text, MANIFEST_FILE);
}

function writeManifest(repo, manifest) {
  validateManifest(manifest, MANIFEST_FILE);
  const file = manifestPath(repo);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(temp, `${JSON.stringify(manifest, null, 2)}\n`);
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function findWave(manifest, id) {
  const wave = manifest.waves.find((w) => w.id === id);
  if (!wave) {
    const known = manifest.waves.map((w) => w.id).join(", ");
    throw new Error(
      `Unknown wave "${id}" in ${MANIFEST_FILE} (waves: ${known})`,
    );
  }
  return wave;
}

function waveByBranch(manifest, branch) {
  const wave = manifest.waves.find((w) => w.branch === branch);
  if (!wave) {
    const known = manifest.waves.map((w) => w.branch).join(", ");
    throw new Error(
      `Branch "${branch || "(detached)"}" is not a wave branch in ${MANIFEST_FILE} (${known}); pass the wave id.`,
    );
  }
  return wave;
}

function doneCount(manifest) {
  return manifest.waves.filter((w) => w.status === "done").length;
}

/** The one next wave, or null when every wave is done. Refuses out of order. */
function nextWave(manifest) {
  for (const wave of manifest.waves) {
    if (wave.status === "done") continue;
    if (wave.status === "pending") return wave;
    throw new Error(
      `${wave.id} is ${wave.status}; resolve it (fix the worktree and rerun "npm run wave:finish -- ${wave.id}", or reset its status in ${MANIFEST_FILE} after removing its worktree) before the chain continues.`,
    );
  }
  return null;
}

/** Replace a wave's runtime fields for the new status. */
function setWaveStatus(wave, status, fields = {}) {
  if (!STATUSES.includes(status))
    throw new Error(`Unknown wave status: ${status}`);
  for (const key of RUNTIME_FIELDS) delete wave[key];
  wave.status = status;
  Object.assign(wave, fields);
  return wave;
}

function worktreePath(mainCheckout, wave) {
  return path.join(mainCheckout, ".opencode", "worktrees", wave.name);
}

function waveLogRel(wave) {
  return `tmp/waves/${wave.id}.log`;
}

function waveLogPath(mainCheckout, wave) {
  return path.join(mainCheckout, "tmp", "waves", `${wave.id}.log`);
}

function kickoffMessage(wave) {
  if (Array.isArray(wave.tasks) && wave.tasks.length > 0) {
    const range =
      wave.tasks.length === 1
        ? wave.tasks[0]
        : `${wave.tasks[0]}\u2013${wave.tasks[wave.tasks.length - 1]}`;
    return `Execute Flow spec phase ${wave.id} (${wave.title}) in this worktree: tasks ${range} only. Follow .opencode/agents/flow-wave.md and the attached plan.`;
  }
  return `Execute Flow refactor wave ${wave.id} (${wave.title}) in this worktree. Follow .opencode/agents/flow-wave.md and the attached plan.`;
}

/** The `opencode run` arguments: fresh top-level session, unattended agent, plan attached. */
function buildOpencodeArgs(manifest, wave) {
  const args = [
    "run",
    "--agent",
    manifest.agent || "flow-wave",
    "--auto",
    "--title",
    `${wave.id}: ${wave.title}`,
  ];
  const model = wave.model || manifest.model;
  if (model) args.push("--model", model);
  args.push("--file", wave.plan, kickoffMessage(wave));
  return args;
}

module.exports = {
  MANIFEST_FILE,
  STATUSES,
  parseManifest,
  validateManifest,
  manifestPath,
  readManifest,
  writeManifest,
  findWave,
  waveByBranch,
  doneCount,
  nextWave,
  setWaveStatus,
  worktreePath,
  waveLogRel,
  waveLogPath,
  kickoffMessage,
  buildOpencodeArgs,
};
