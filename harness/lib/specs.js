"use strict";
/**
 * Spec workflow helpers (harness/docs/WORKFLOW.md § Spec lifecycle).
 *
 * Durable artifacts — specs, plans, tasks, mockup HTML, research and
 * evaluation notes — are tracked under `specs/<NNN>-<name>/`. `tmp/` is
 * gitignored scratch for logs, caches and worktree work only.
 */

const fs = require("fs");
const path = require("path");

const MOCKUP_NON_PATH = /^\((?:manual|not retained[^)]*)\)$/i;

function slugify(name) {
  return (
    String(name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "untitled"
  );
}

function normalizeRel(root, file) {
  const abs = path.isAbsolute(file)
    ? path.resolve(file)
    : path.resolve(root, file);
  const normalized = abs.split(path.sep).join("/");
  const rootPrefix = root.split(path.sep).join("/") + "/";
  return normalized.startsWith(rootPrefix)
    ? normalized.slice(rootPrefix.length)
    : normalized;
}

/** True for `(manual)` or `(not retained ...)` mockup metadata. */
function isNonPathMockup(value) {
  return MOCKUP_NON_PATH.test(String(value ?? "").trim());
}

function nextSpecDir(root, slug) {
  const specsDir = path.join(root, "specs");
  let max = 0;
  if (fs.existsSync(specsDir)) {
    for (const entry of fs.readdirSync(specsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const m = /^(\d{3})-/.exec(entry.name);
      if (m) max = Math.max(max, Number(m[1]));
    }
  }
  return path.posix.join(
    "specs",
    `${String(max + 1).padStart(3, "0")}-${slug}`,
  );
}

/**
 * Copies a mockup HTML file into the owning spec folder unless it already
 * lives there. Returns `{ rel, abs }` for the tracked location.
 */
function copyMockupIntoSpec(root, mockupOpt, specDir) {
  const sourceAbs = path.resolve(root, mockupOpt);
  if (!fs.existsSync(sourceAbs)) throw new Error(`mockup not found: ${mockupOpt}`);
  if (!fs.statSync(sourceAbs).isFile()) throw new Error(`mockup must be a file: ${mockupOpt}`);
  const sourceRel = normalizeRel(root, sourceAbs);
  if (sourceRel.startsWith(`${specDir}/`)) {
    return { rel: sourceRel, abs: sourceAbs };
  }
  const baseName = path.posix.basename(sourceRel);
  const name = /\.html?$/i.test(baseName) ? baseName : "mockup.html";
  const rel = path.posix.join(specDir, name);
  const abs = path.join(root, rel);
  if (fs.existsSync(abs)) throw new Error(`${rel} already exists`);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.copyFileSync(sourceAbs, abs);
  return { rel, abs };
}

function splitSections(text) {
  const out = new Map();
  let current = null;
  for (const line of String(text).split(/\r?\n/)) {
    const h = /^##\s+(.+?)\s*$/.exec(line);
    if (h) {
      current = h[1].toLowerCase();
      out.set(current, []);
    } else if (current) {
      out.get(current).push(line);
    }
  }
  return out;
}

function specScaffold({ name, specDirName, mockup, today }) {
  return [
    `# Feature Specification: ${name}`,
    "",
    `**Spec**: \`${specDirName}\``,
    `**Mockup**: \`${mockup}\``,
    `**Created**: ${today}`,
    "**Status**: Draft",
    "**Workflow**: spec-kit",
    "**Surfaces**:",
    "**Default state**:",
    "**Visual evidence**:",
    "**Distinct from**:",
    "",
    "## Sections",
    "",
    "- Understanding",
    "- Approaches considered",
    "- Problem",
    "- User scenarios",
    "- Requirements",
    "- Clarifications",
    "- Acceptance criteria",
    "- Out of scope",
    "- Testing",
    "- Files",
    "",
    "## Understanding",
    "",
    "<!-- Fill before implementation: record the goal, scope, assumptions/exclusions and the owner's confirmed paraphrase. -->",
    "- **Goal**:",
    "- **Scope**:",
    "- **Assumptions / exclusions**:",
    "- **Confirmed paraphrase**:",
    "",
    "## Approaches considered",
    "",
    "<!-- Record alternatives and the chosen approach; for a trivial change, note why no alternative was needed. -->",
    "- **Option 1**:",
    "- **Option 2**:",
    "- **Chosen**:",
    "",
    "## Problem",
    "",
    "Describe the gap between the product and the desired behaviour.",
    "",
    "## User scenarios",
    "",
    "- As a user, I want ... so that ... (replace with concrete scenarios).",
    "",
    "## Requirements",
    "",
    "- **FR-001**: Describe one observable behaviour the product must implement.",
    "",
    "## Clarifications",
    "",
    "- None.",
    "",
    "## Acceptance criteria",
    "",
    "- **AC-001** (FR-001): Describe the result a check can verify.",
    "",
    "## Out of scope",
    "",
    "- List deliberate exclusions.",
    "",
    "## Testing",
    "",
    "- Layer: `harness/docs/TESTING.md § Which layer verifies your change?`",
    "- Proof: replace with the focused test/check command for each acceptance criterion; map AC-001 to it.",
    "- `npm run gate`.",
    "",
    "## Files",
    "",
    "| File | Role |",
    "| --- | --- |",
    "| Fill in only files actually modified. | |",
    "",
  ].join("\n");
}

function planScaffold({ name, today }) {
  return [
    `# Implementation Plan: ${name}`,
    "",
    "**Spec**: [spec.md](spec.md)",
    `**Created**: ${today}`,
    "",
    "## Approach",
    "",
    "- Outline the smallest complete change and the existing pieces it reuses.",
    "",
    "## Architecture and contracts",
    "",
    "- Layers, message types/payloads, state or persistence touched, or \"none\".",
    "",
    "## Files and layers",
    "",
    "- Exact files/areas to change and the test layer for each.",
    "",
    "## Risks and out of scope",
    "",
    "- Trade-offs, risks and explicit exclusions.",
    "",
  ].join("\n");
}

function tasksScaffold({ name }) {
  return [
    `# Tasks: ${name}`,
    "",
    "**Input**: [spec.md](spec.md), [plan.md](plan.md)",
    "",
    "## Phase 1: Implementation",
    "",
    "- [ ] T001 Describe the first implementation task (FR-001)",
    "",
    "## Phase 2: Verification",
    "",
    "- [ ] T002 Write or upgrade the check for AC-001, then run the gate (FR-001, AC-001)",
    "",
  ].join("\n");
}

function checklistScaffold({ name }) {
  return [
    `# Requirements checklist: ${name}`,
    "",
    "- [ ] Every requirement has a numbered FR id and an AC that a check verifies.",
    "- [ ] Plan names the test layer and the files or areas touched.",
    "- [ ] Tasks cover every FR (and AC) and are checked before Status: Implemented.",
    "- [ ] Mockups, research notes and evaluation reports are tracked under this spec folder.",
    "- [ ] Spec review recorded in `spec-review.md` (advisory; `flow-spec-reviewer` dispatched before implementation).",
    "- [ ] Linked checks/tests pass and `npm run gate` is green.",
    "",
  ].join("\n");
}

function createSpec(root, opts = {}) {
  const name = String(opts.name ?? "").trim();
  if (!name) throw new Error("spec:new needs a feature name");
  const slug = slugify(name);
  const dirRel = nextSpecDir(root, slug);
  const specDirName = path.posix.basename(dirRel);
  const dirAbs = path.join(root, dirRel);
  if (fs.existsSync(dirAbs)) {
    throw new Error(`${dirRel} already exists; edit it instead of overwriting`);
  }
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const mockupOpt = opts.mockup ?? opts.html;
  let mockupValue = "(manual)";
  if (mockupOpt) {
    const sourceAbs = path.resolve(root, mockupOpt);
    if (!fs.existsSync(sourceAbs)) throw new Error(`mockup not found: ${mockupOpt}`);
    if (!fs.statSync(sourceAbs).isFile()) throw new Error(`mockup must be a file: ${mockupOpt}`);
    const baseName = path.posix.basename(normalizeRel(root, sourceAbs));
    mockupValue = path.posix.join(
      dirRel,
      /\.html?$/i.test(baseName) ? baseName : "mockup.html",
    );
  }
  fs.mkdirSync(dirAbs, { recursive: true });
  const files = {
    "spec.md": specScaffold({ name, specDirName, mockup: mockupValue, today }),
    "plan.md": planScaffold({ name, today }),
    "tasks.md": tasksScaffold({ name }),
    "checklist.md": checklistScaffold({ name }),
  };
  for (const [file, text] of Object.entries(files)) {
    fs.writeFileSync(path.join(dirAbs, file), text);
  }
  if (mockupOpt) {
    copyMockupIntoSpec(root, mockupOpt, dirRel);
  }
  return {
    dir: dirRel,
    spec: path.posix.join(dirRel, "spec.md"),
    plan: path.posix.join(dirRel, "plan.md"),
    tasks: path.posix.join(dirRel, "tasks.md"),
    checklist: path.posix.join(dirRel, "checklist.md"),
    mockup: mockupValue,
  };
}

module.exports = {
  slugify,
  normalizeRel,
  isNonPathMockup,
  nextSpecDir,
  copyMockupIntoSpec,
  splitSections,
  createSpec,
  specScaffold,
  planScaffold,
  tasksScaffold,
  checklistScaffold,
};
