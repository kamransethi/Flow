"use strict";
/**
 * Agent eval suite helpers (harness/evals/README.md, specs/187-agent-evals/).
 * Tasks are tracked JSON definitions with code-based outcome checks. Graders
 * run on the produced tree (not an exact tool sequence); trials can be repeated
 * and summarized with pass@1 / pass@k / pass^k. A model rubric judge is an
 * optional, clearly separated input whose output is validated here.
 */

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { listRepoFiles } = require("./repoFiles");

const CHECK_TYPES = new Set([
  "command",
  "changed-path",
  "no-changed-path",
  "file-exists",
  "no-tmp-refs",
  "file-matches",
]);
const KINDS = new Set(["capability", "regression"]);
const TMP_REF = /(^|[^A-Za-z0-9_-])tmp[\\/]/;
const IGNORE = "lint-specs-ignore";

function globToRegex(pattern) {
  let re = "";
  const text = String(pattern);
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "*") {
      if (text[i + 1] === "*") {
        i++;
        if (text[i + 1] === "/") {
          i++;
          re += "(?:.*/)?";
        } else re += ".*";
      } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

function validateTask(task) {
  const problems = [];
  if (!task || typeof task !== "object" || Array.isArray(task)) {
    return ["must be a JSON object"];
  }
  const has = (obj, key) => typeof obj[key] === "string" && obj[key].trim().length > 0;
  if (!has(task, "id") || !/^[a-z0-9][a-z0-9-]*$/.test(task.id)) {
    problems.push('id must match /^[a-z0-9][a-z0-9-]*$/');
  }
  if (!has(task, "title")) problems.push("title must be a non-empty string");
  if (!has(task, "prompt")) problems.push("prompt must be a non-empty string");
  if (!has(task, "reference")) {
    problems.push("reference must describe the reference solution");
  }
  if (!KINDS.has(task.kind)) problems.push("kind must be capability or regression");
  if (task.setup !== undefined && typeof task.setup !== "string") {
    problems.push("setup must be a string when present");
  }
  if (task.rubric !== undefined && !has(task, "rubric")) {
    problems.push("rubric must be a non-empty string when present");
  }
  if (!Array.isArray(task.checks) || task.checks.length === 0) {
    problems.push("checks must be a non-empty array");
    return problems;
  }
  task.checks.forEach((check, index) => {
    const where = `checks[${index}]`;
    if (!check || typeof check !== "object" || Array.isArray(check)) {
      problems.push(`${where} must be an object`);
      return;
    }
    if (!CHECK_TYPES.has(check.type)) {
      problems.push(`${where}.type must be one of ${[...CHECK_TYPES].join(", ")}`);
      return;
    }
    if (check.type === "command") {
      if (!has(check, "command")) problems.push(`${where}.command must be a non-empty string`);
      if (check.timeoutMs !== undefined && !(Number.isFinite(check.timeoutMs) && check.timeoutMs > 0)) {
        problems.push(`${where}.timeoutMs must be a positive number`);
      }
    } else if (check.type === "changed-path" || check.type === "no-changed-path" || check.type === "file-exists") {
      if (!has(check, "pattern")) problems.push(`${where}.pattern must be a non-empty string`);
    } else if (check.type === "no-tmp-refs") {
      if (
        check.paths !== undefined &&
        (!Array.isArray(check.paths) || check.paths.some((p) => typeof p !== "string" || !p.trim()))
      ) {
        problems.push(`${where}.paths must be an array of repo-relative directories`);
      }
    } else if (check.type === "file-matches") {
      if (!has(check, "path")) problems.push(`${where}.path must be a non-empty string`);
      if (!has(check, "pattern")) problems.push(`${where}.pattern must be a non-empty string`);
      else {
        try {
          new RegExp(check.pattern);
        } catch {
          problems.push(`${where}.pattern is not a valid regular expression`);
        }
      }
    }
  });
  return problems;
}

function loadTasks(root) {
  const dir = path.join(root, "harness/evals/tasks");
  const problems = [];
  const tasks = [];
  if (!fs.existsSync(dir)) {
    return { tasks, problems: [`missing task directory harness/evals/tasks`] };
  }
  const seen = new Set();
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    let task;
    try {
      task = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    } catch (err) {
      problems.push(`harness/evals/tasks/${file}: ${err.message}`);
      continue;
    }
    for (const p of validateTask(task)) problems.push(`harness/evals/tasks/${file}: ${p}`);
    if (!task || typeof task !== "object" || Array.isArray(task)) continue;
    if (typeof task.id === "string") {
      if (seen.has(task.id)) problems.push(`harness/evals/tasks/${file}: duplicate id ${task.id}`);
      seen.add(task.id);
    }
    if (typeof task.rubric === "string") {
      const rubric = path.join(root, "harness/evals/rubrics", `${task.rubric}.md`);
      if (!fs.existsSync(rubric)) {
        problems.push(`harness/evals/tasks/${file}: rubric ${task.rubric} not found in harness/evals/rubrics`);
      } else {
        const text = fs.readFileSync(rubric, "utf8");
        if (rubricDimensions(text).length === 0) {
          problems.push(`harness/evals/tasks/${file}: rubric ${task.rubric} has no "- \`dimension\`:" lines`);
        }
      }
    }
    tasks.push(task);
  }
  return { tasks, problems };
}

function findTask(tasks, id) {
  return tasks.find((t) => t.id === id) ?? null;
}

function gitOutput(cwd, args) {
  try {
    return spawnSync("git", args, {
      cwd,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch {
    return { status: 1, stdout: "" };
  }
}

/** Changed paths relative to `base` (default HEAD), including untracked non-ignored files. */
function changedPaths(root, base = "HEAD") {
  const out = new Set();
  const diff = gitOutput(root, ["diff", "--name-only", base]);
  if (diff.status === 0) {
    for (const f of String(diff.stdout).split(/\r?\n/)) if (f.trim()) out.add(f.trim().replace(/\\/g, "/"));
  }
  const untracked = gitOutput(root, ["ls-files", "--others", "--exclude-standard"]);
  if (untracked.status === 0) {
    for (const f of String(untracked.stdout).split(/\r?\n/)) if (f.trim()) out.add(f.trim().replace(/\\/g, "/"));
  }
  return [...out].sort();
}

function runCheck(check, { root, changed, runCommand }) {
  switch (check.type) {
    case "command": {
      const status = runCommand(check.command, check.timeoutMs ?? 120000);
      return { type: check.type, ok: status === 0, detail: `${check.command} exited ${status}` };
    }
    case "changed-path": {
      const re = globToRegex(check.pattern);
      const hits = changed.filter((p) => re.test(p));
      return {
        type: check.type,
        ok: hits.length > 0,
        detail: hits.length ? hits.join(", ") : `no changed path matches ${check.pattern}`,
      };
    }
    case "no-changed-path": {
      const re = globToRegex(check.pattern);
      const hits = changed.filter((p) => re.test(p));
      return {
        type: check.type,
        ok: hits.length === 0,
        detail: hits.length ? `forbidden changed path(s): ${hits.join(", ")}` : "clean",
      };
    }
    case "file-exists": {
      const re = globToRegex(check.pattern);
      const hits = listRepoFiles(root).filter((p) => re.test(p));
      return {
        type: check.type,
        ok: hits.length > 0,
        detail: hits.length ? hits.slice(0, 5).join(", ") : `no file matches ${check.pattern}`,
      };
    }
    case "file-matches": {
      const re = new RegExp(check.pattern);
      const matchesPath = check.path.includes("*");
      const candidates = matchesPath
        ? listRepoFiles(root).filter((p) => globToRegex(check.path).test(p))
        : [check.path];
      if (candidates.length === 0) {
        return { type: check.type, ok: false, detail: `no file matches ${check.path}` };
      }
      const existing = candidates.filter((p) => {
        try {
          return fs.statSync(path.join(root, p)).isFile();
        } catch {
          return false;
        }
      });
      if (existing.length === 0) {
        return { type: check.type, ok: false, detail: `${check.path} is not an existing file` };
      }
      const hit = existing.find((p) => re.test(fs.readFileSync(path.join(root, p), "utf8")));
      return {
        type: check.type,
        ok: Boolean(hit),
        detail: hit
          ? `${hit} matches ${check.pattern}`
          : `${check.path} does not match ${check.pattern}`,
      };
    }
    case "no-tmp-refs": {
      const dirs = check.paths ?? ["specs"];
      const files = listRepoFiles(root).filter((p) =>
        dirs.some((d) => p === d || p.startsWith(`${d.replace(/\/$/, "")}/`)),
      );
      const hits = [];
      for (const file of files) {
        if (!/\.(md|html?|json|txt)$/i.test(file)) continue;
        const abs = path.join(root, file);
        let text;
        try {
          text = fs.readFileSync(abs, "utf8");
        } catch {
          continue;
        }
        text.split(/\r?\n/).forEach((line, i) => {
          if (line.includes(IGNORE)) return;
          if (TMP_REF.test(line)) hits.push(`${file}:${i + 1}`);
        });
      }
      return {
        type: check.type,
        ok: hits.length === 0,
        detail: hits.length ? `tmp/ references: ${hits.slice(0, 5).join(", ")}` : "no tmp/ references",
      };
    }
    default:
      return { type: check.type, ok: false, detail: `unknown check type ${check.type}` };
  }
}

function gradeTask(task, { root, base = "HEAD", runCommand, changed }) {
  const run = runCommand ?? (() => 1);
  const paths = changed ?? changedPaths(root, base);
  const checks = task.checks.map((check) => runCheck(check, { root, changed: paths, runCommand: run }));
  const passed = checks.filter((c) => c.ok).length;
  const total = checks.length;
  return {
    taskId: task.id,
    pass: passed === total,
    passed,
    total,
    score: total > 0 ? passed / total : 0,
    checks,
  };
}

function choose(n, k) {
  if (k < 0 || k > n) return 0;
  const r = Math.min(k, n - k);
  let out = 1;
  for (let i = 1; i <= r; i++) out = (out * (n - r + i)) / i;
  return out;
}

/**
 * Summarize trials for one task. pass@k is the unbiased "at least one pass in
 * k trials" estimator 1 - C(n-c,k)/C(n,k); pass^k is C(c,k)/C(n,k). Both are
 * null when k is not an integer in 1..n (the number of observed trials).
 */
function summarizeTaskTrials(trials, k = trials.length) {
  const n = trials.length;
  const passed = trials.filter((t) => t.pass).length;
  const p = n > 0 ? passed / n : 0;
  const meanScore = n > 0 ? trials.reduce((s, t) => s + (t.score ?? (t.pass ? 1 : 0)), 0) / n : 0;
  const validK = Number.isInteger(k) && k >= 1 && k <= n;
  const total = validK ? choose(n, k) : 1;
  return {
    trials: n,
    passed,
    meanScore,
    passAt1: p,
    passAtK: validK ? (passed === 0 ? 0 : 1 - choose(n - passed, k) / total) : null,
    passAllK: validK ? choose(passed, k) / total : null,
  };
}

/** Dimension ids from rubric lines like "- `clarity`: ...". */
function rubricDimensions(text) {
  const out = [];
  for (const m of String(text ?? "").matchAll(/^\s*[-*]\s+`([a-z0-9-]+)`\s*:/gm)) {
    if (!out.includes(m[1])) out.push(m[1]);
  }
  return out;
}

/** Aggregate a judge result's dimension scores; null is Unknown and excluded from the mean. */
function summarizeJudge(value) {
  const dims = value?.dimensions ?? {};
  const scores = {};
  const unknowns = [];
  let sum = 0;
  let count = 0;
  for (const [name, dim] of Object.entries(dims)) {
    if (!dim || dim.score === null || dim.score === undefined) {
      scores[name] = null;
      unknowns.push(name);
    } else {
      scores[name] = dim.score;
      sum += dim.score;
      count++;
    }
  }
  return {
    dimensions: Object.keys(dims).length,
    scores,
    unknowns,
    mean: count > 0 ? sum / count : null,
  };
}

/** All balanced JSON objects in text (quotes and escapes respected), in order. */
function jsonObjects(text) {
  const out = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === "}" && depth > 0) {
      depth--;
      if (depth === 0 && start >= 0) {
        out.push(text.slice(start, i + 1));
        start = -1;
      }
    }
  }
  return out;
}

/** Parse a rubric judge's JSON output; scores are 0..1 or null (Unknown). */
function parseJudgeResult(text) {
  const raw = String(text ?? "").trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  const body = fenced ? fenced[1].trim() : raw;
  let value;
  try {
    value = JSON.parse(body);
  } catch {
    const candidates = jsonObjects(body);
    if (candidates.length === 0) return { ok: false, problem: "judge output has no JSON object" };
    let lastError = null;
    for (const candidate of candidates) {
      try {
        value = JSON.parse(candidate);
        lastError = null;
        break;
      } catch (err) {
        lastError = err;
      }
    }
    if (lastError) return { ok: false, problem: `judge output is not valid JSON: ${lastError.message}` };
  }
  if (!value || typeof value !== "object" || !value.dimensions || typeof value.dimensions !== "object" || Array.isArray(value.dimensions)) {
    return { ok: false, problem: "judge output needs a dimensions object" };
  }
  if (Object.keys(value.dimensions).length === 0) {
    return { ok: false, problem: "judge output has no dimensions" };
  }
  for (const [name, dim] of Object.entries(value.dimensions)) {
    if (!dim || typeof dim !== "object" || Array.isArray(dim)) {
      return { ok: false, problem: `dimension ${name} must be an object` };
    }
    const score = dim.score;
    if (score !== null && !(typeof score === "number" && score >= 0 && score <= 1)) {
      return { ok: false, problem: `dimension ${name} score must be 0..1 or null (Unknown)` };
    }
    if (typeof dim.rationale !== "string") {
      return { ok: false, problem: `dimension ${name} needs a rationale string` };
    }
  }
  return { ok: true, value };
}

module.exports = {
  CHECK_TYPES,
  KINDS,
  globToRegex,
  validateTask,
  loadTasks,
  findTask,
  changedPaths,
  runCheck,
  gradeTask,
  summarizeTaskTrials,
  rubricDimensions,
  summarizeJudge,
  parseJudgeResult,
};
