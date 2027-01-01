"use strict";
/**
 * Reviewer model preflight (spec 279): the reviewer agents pin their model in
 * frontmatter; this reads those pins and checks they are present in
 * `opencode models`. The runner is injectable so tests do not need OpenCode.
 */

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const REVIEWER_AGENT_FILES = [
  ".opencode/agents/flow-reviewer.md",
  ".opencode/agents/flow-spec-reviewer.md",
];

/** The `model:` value from a Markdown agent's frontmatter, or null. */
function readPinnedModel(text) {
  const lines = String(text || "").split(/\r?\n/);
  if (lines[0]?.trim() !== "---") return null;
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line === "---") break;
    const match = /^model:\s*(.+)$/.exec(line);
    if (match) return match[1].trim().replace(/^["']|["']$/g, "");
  }
  return null;
}

/** Expected reviewer agents with their pinned model, or null when missing/unpinned. */
function readReviewerModels(root) {
  return REVIEWER_AGENT_FILES.map((file) => {
    const abs = path.join(root, file);
    if (!fs.existsSync(abs)) return { agent: path.basename(file, ".md"), file, model: null };
    return {
      agent: path.basename(file, ".md"),
      file,
      model: readPinnedModel(fs.readFileSync(abs, "utf8")),
    };
  });
}

function defaultRun() {
  const bin = process.env.FLOW_OPENCODE_BIN || "opencode";
  return spawnSync(bin, ["models"], { encoding: "utf8", timeout: 30000 });
}

function parseModelsOutput(text) {
  return new Set(
    String(text || "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean),
  );
}

/**
 * Check every pinned reviewer model against `opencode models`. Returns
 * `{ ok, models: [{ agent, file, model, available }], reason }`.
 */
function checkReviewerModels(root, { run = defaultRun } = {}) {
  const models = readReviewerModels(root);
  const missing = models.filter((entry) => !entry.model);
  if (missing.length > 0) {
    return {
      ok: false,
      models: models.map((entry) => ({ ...entry, available: false })),
      reason: `missing model pin in ${missing.map((entry) => entry.file).join(", ")}`,
    };
  }
  const result = run();
  if (result.error || result.status !== 0) {
    const detail =
      result.error?.message ||
      String(result.stderr || result.stdout || "").trim() ||
      `exit ${result.status}`;
    return {
      ok: false,
      models: models.map((entry) => ({ ...entry, available: false })),
      reason: `opencode models failed: ${detail}`,
    };
  }
  const available = parseModelsOutput(result.stdout);
  const checked = models.map((entry) => ({
    ...entry,
    available: available.has(entry.model),
  }));
  const unavailable = checked.filter((entry) => !entry.available);
  return {
    ok: unavailable.length === 0,
    models: checked,
    reason:
      unavailable.length === 0
        ? null
        : `unavailable: ${unavailable.map((entry) => entry.model).join(", ")}`,
  };
}

/** One-line status for session start; null when there are no reviewer agents. */
function formatReviewerModelStatus(result) {
  if (!result || result.models.length === 0) return null;
  if (result.ok) {
    return `Reviewer models: ${result.models.map((entry) => entry.model).join(", ")} (ok)`;
  }
  return `REVIEWER MODEL WARNING: ${result.reason}. Run npm run check:review-model and fix the provider/model before dispatching a reviewer.`;
}

module.exports = {
  REVIEWER_AGENT_FILES,
  checkReviewerModels,
  formatReviewerModelStatus,
  parseModelsOutput,
  readPinnedModel,
  readReviewerModels,
};
