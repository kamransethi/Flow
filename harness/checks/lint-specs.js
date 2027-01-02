#!/usr/bin/env node
/**
 * harness/checks/lint-specs.js
 *
 * Every specs/<NNN>-<name>/spec.md has a `**Status**:` line whose value starts
 * with one of the allowed statuses (harness/docs/WORKFLOW.md § Spec lifecycle):
 *
 *   Draft · In progress · In validation · Implemented (YYYY-MM-DD) · Superseded
 *
 * Text may follow the status. An `Implemented` line must carry its date and
 * must not say the work is uncommitted or list open items; those go on their
 * own `**Open items**:` line or into a follow-up spec.
 *
 * Every spec declares `**Workflow**: spec-kit | mockup-frames | record`.
 * Durable artifacts stay in specs/: no tmp scratch path in tracked spec text,
 * `**Mockup**` points at an existing `specs/...` file or `(manual)` /
 * `(not retained ...)`. `mockup-frames` specs need `## Frame requirements`.
 * Numbered spec folders must have unique three-digit numbers. `spec-kit` specs
 * need `plan.md`, `tasks.md`, `checklist.md`, a concrete `## Understanding`
 * section outside fenced code (not empty or placeholder; legacy specs may be
 * listed in harness/checks/baselines/spec-understanding-baseline.json), numbered
 * FR/AC ids, task coverage of every FR and AC, and checked tasks before
 * Implemented.
 *
 * Run:  node harness/checks/lint-specs.js        (npm run lint:specs, part of lint:all)
 * Env:  LINT_SPECS_ROOT  scan a different root (tests)
 */

"use strict";

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { isNonPathMockup, splitSections } = require("../lib/specs");

const ALLOWED = ["Draft", "In progress", "In validation", "Implemented", "Superseded"];
const WORKFLOWS = ["spec-kit", "mockup-frames", "record"];
const IMPLEMENTED = /^Implemented \(\d{4}-\d{2}-\d{2}/;
const NOT_DONE = /not (?:yet )?committed|uncommitted|open items?|\bTODO\b/i;
const TMP_REF = /(^|[^A-Za-z0-9_-])tmp[\\/]/;
const IGNORE = "lint-specs-ignore";
const FR_RE = /\bFR-\d{3,}\b/g;
const AC_RE = /\bAC-\d{3,}\b/g;
const TEXT_FILE = /\.(md|markdown|json|txt|ya?ml)$/i;
const UNDERSTANDING_BASELINE = "harness/checks/baselines/spec-understanding-baseline.json";
const BASELINE_ENTRY = /^specs\/\d{3}-[a-z0-9][a-z0-9-]*$/;
const PLACEHOLDER_VALUES = new Set(["none", "n a", "na", "todo", "tbd", "tba", "unknown", "placeholder"]);
/** Specs created after this date must dogfood the validation-loop rules. */
const NEW_RULES_CUTOFF = "2026-12-29";
const ESCAPED_DEFECTS = "harness/state/escaped-defects.json";
const DEFECT_CLASSIFICATIONS = new Set([
  "spec-gap",
  "seam-untested",
  "fixture-scale",
  "default-state",
  "visual-judgement",
]);
const SURFACES_EXEMPT = /^none\s*\(\s*internal\s*[,:][^)]+\)/i;
const NO_UI_VISUAL_EXEMPT = /^none\s*\(\s*no ui\s*,[^)]+\)/i;
const DEFAULT_OFF_RE = /\b(?:off by default|default[- ]off|disabled by default|opt-in|behind (?:a |the )?flag|flag[- ]gated)\b/i;

/** The status value of a spec, or null when it has no status line. */
function readStatus(text) {
  const m = /^\*\*Status(?:\*\*:|:\*\*)\s*(.+)$/m.exec(text);
  return m ? m[1].trim() : null;
}

/** Error message for one status value, or null when it is valid. */
function checkStatus(status) {
  if (status === null) return "has no **Status**: line";
  const base = ALLOWED.find((s) => status.startsWith(s) && !/[\w-]/.test(status.charAt(s.length)));
  if (!base) {
    return `status "${status.slice(0, 50)}" is not one of: Draft, In progress, In validation, Implemented (YYYY-MM-DD), Superseded`;
  }
  if (base === "Implemented") {
    if (!IMPLEMENTED.test(status)) return 'an Implemented status needs its date: "Implemented (YYYY-MM-DD)"';
    if (NOT_DONE.test(status)) {
      return "an Implemented status must not say the work is uncommitted or list open items; move them to an **Open items**: line";
    }
  }
  return null;
}

function readMockup(text) {
  const m = /^\*\*Mockup(?:\*\*:|:\*\*)\s*(.+)$/m.exec(text);
  if (!m) return null;
  return m[1].trim().replace(/^`|`$/g, "").trim();
}

function readWorkflow(text) {
  const m = /^\*\*Workflow(?:\*\*:|:\*\*)\s*(.+)$/m.exec(text);
  return m ? m[1].trim().split(/\s+/)[0] : null;
}

function readMetaLine(text, label) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(
    `^\\*\\*${escaped}(?:\\*\\*:|:\\*\\*)\\s*(.+)$`,
    "m",
  ).exec(text);
  return m ? m[1].trim() : null;
}

function readCreated(text) {
  const value = readMetaLine(text, "Created");
  return value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;
}

function isTrackedFile(root, rel) {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return false;
  if (!fs.existsSync(path.join(root, ".git"))) return true;
  const result = spawnSync(
    "git",
    ["-C", root, "ls-files", "--error-unmatch", "--", rel],
    { stdio: "ignore" },
  );
  return result.status === 0;
}

function isPlaceholder(value) {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  return !normalized || PLACEHOLDER_VALUES.has(normalized);
}

/** Spec metadata lines only count outside fenced code blocks. */
function stripFenced(text) {
  const out = [];
  let fence = null;
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fence) {
      const close = /^\s*(`{3,}|~{3,})\s*$/.exec(line);
      if (close && close[1][0] === fence.char && close[1].length >= fence.length) fence = null;
      out.push("");
      continue;
    }
    if (m) {
      fence = { char: m[1][0], length: m[1].length };
      out.push("");
      continue;
    }
    out.push(line);
  }
  return out.join("\n");
}

function textFiles(root, dirRel) {
  const out = [];
  const walk = (rel) => {
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) return;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      const childRel = `${rel}/${entry.name}`;
      if (entry.isDirectory()) walk(childRel);
      else if (TEXT_FILE.test(entry.name)) out.push(childRel);
    }
  };
  walk(dirRel);
  return out.sort();
}

/** Presence and concreteness of `## Understanding`; scaffold prompts and placeholders do not count. */
function understandingStatus(specText) {
  const sections = splitSections(specText);
  if (!sections.has("understanding")) return { present: false, concrete: false };
  const text = (sections.get("understanding") || [])
    .join("\n")
    .replace(/<!--[\s\S]*?-->/g, "");
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim();
    if (!line) continue;
    if (/^#{1,6}\s+/.test(line)) continue;
    line = line.replace(/^[-*+]\s+/, "");
    if (
      /^(?:TODO|TBD|TBA)\b/.test(line) ||
      /^(?:todo|tbd|tba)(?:\s*[:\-–—]|\s*$)/i.test(line)
    ) {
      continue;
    }
    if (
      /^\*\*(?:goal|scope|assumptions?(?:\s*\/\s*exclusions?)?|exclusions?|confirmed paraphrase)\*\*\s*:?\s*$/i.test(
        line,
      )
    ) {
      continue;
    }
    line = line
      .replace(
        /^(?:\*\*[^*]+\*\*\s*:\s*|[A-Za-z][A-Za-z /'-]{0,60}:\s*)/,
        "",
      )
      .trim();
    if (!line) continue;
    if (/^<[^>]*>$/.test(line)) continue;
    const normalized = line
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!normalized || PLACEHOLDER_VALUES.has(normalized)) continue;
    return { present: true, concrete: true };
  }
  return { present: true, concrete: false };
}

function loadUnderstandingBaseline(root, problems) {
  const entries = [];
  const paths = new Set();
  const file = path.join(root, UNDERSTANDING_BASELINE);
  if (!fs.existsSync(file)) return { entries, paths };
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    problems.push(`${UNDERSTANDING_BASELINE} is not valid JSON: ${err.message}`);
    return { entries, paths };
  }
  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data) ||
    !Array.isArray(data.specs)
  ) {
    problems.push(`${UNDERSTANDING_BASELINE} must be an object with a "specs" array`);
    return { entries, paths };
  }
  data.specs.forEach((entry, index) => {
    if (typeof entry !== "string") {
      problems.push(`${UNDERSTANDING_BASELINE} specs[${index}] must be a string`);
      return;
    }
    if (!BASELINE_ENTRY.test(entry)) {
      problems.push(`${UNDERSTANDING_BASELINE} entry "${entry}" is malformed; use specs/<NNN>-<name>`);
      return;
    }
    if (paths.has(entry)) {
      problems.push(`${UNDERSTANDING_BASELINE} has duplicate entry ${entry}`);
      return;
    }
    paths.add(entry);
    entries.push(entry);
  });
  return { entries, paths };
}

function lintSpecKit(root, dirRel, specText, status, problems) {
  const specRel = `${dirRel}/spec.md`;
  for (const file of ["plan.md", "tasks.md", "checklist.md"]) {
    if (!fs.existsSync(path.join(root, dirRel, file))) {
      problems.push(`${specRel} is spec-kit but ${dirRel}/${file} is missing`);
    }
  }
  const sections = splitSections(specText);
  const requirements = (sections.get("requirements") || []).join("\n");
  const acceptance = (sections.get("acceptance criteria") || []).join("\n");
  if (!sections.has("requirements")) {
    problems.push(`${specRel} is spec-kit but has no "## Requirements" section`);
  }
  if (!sections.has("acceptance criteria")) {
    problems.push(`${specRel} is spec-kit but has no "## Acceptance criteria" section`);
  }
  const rawFids = requirements.match(FR_RE) || [];
  const fids = [...new Set(rawFids)];
  const duplicateFids = [...new Set(rawFids.filter((id, i) => rawFids.indexOf(id) !== i))];
  if (duplicateFids.length > 0) {
    problems.push(`${specRel} has duplicate requirement id(s): ${duplicateFids.join(", ")}`);
  }
  if (sections.has("requirements") && fids.length === 0) {
    problems.push(`${specRel} has no FR-### requirement id`);
  }

  const acBlocks = [];
  let current = null;
  for (const line of acceptance.split(/\r?\n/)) {
    const m = /^\s*[-*]\s+\*\*(AC-\d{3,})\*\*(.*)$/.exec(line);
    if (m) {
      current = { id: m[1], text: line };
      acBlocks.push(current);
    } else if (current) {
      current.text += `\n${line}`;
    }
  }
  const aids = [...new Set(acBlocks.map((b) => b.id))];
  if (sections.has("acceptance criteria") && acBlocks.length === 0) {
    problems.push(`${specRel} has no "- **AC-###**" acceptance criterion`);
  }
  const acFrs = new Set();
  const seenAids = new Set();
  for (const block of acBlocks) {
    if (seenAids.has(block.id)) problems.push(`${specRel} has duplicate ${block.id}`);
    seenAids.add(block.id);
    const refs = block.text.match(FR_RE) || [];
    if (refs.length === 0) {
      problems.push(`${specRel} ${block.id} has no FR-### reference`);
    }
    for (const ref of refs) {
      if (!fids.includes(ref)) problems.push(`${specRel} ${block.id} references unknown ${ref}`);
      acFrs.add(ref);
    }
  }
  for (const fid of fids) {
    if (!acFrs.has(fid)) problems.push(`${specRel} requirement ${fid} has no acceptance criterion`);
  }

  const tasksPath = path.join(root, dirRel, "tasks.md");
  if (!fs.existsSync(tasksPath)) return;
  const tasksText = fs.readFileSync(tasksPath, "utf8");
  const tasksRel = `${dirRel}/tasks.md`;
  const lines = tasksText.split(/\r?\n/);
  const covered = new Set();
  const coveredAcs = new Set();
  let taskCount = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*-\s+\[([ xX])\]\s+(T\d+)\b(.*)$/.exec(lines[i]);
    if (!m) continue;
    taskCount++;
    const [, mark, tid, rest] = m;
    const refs = rest.match(FR_RE) || [];
    if (refs.length === 0) problems.push(`${tasksRel}:${i + 1} ${tid} has no FR-### reference`);
    for (const ref of refs) {
      if (!fids.includes(ref)) problems.push(`${tasksRel}:${i + 1} ${tid} references unknown ${ref}`);
      covered.add(ref);
    }
    for (const ac of rest.match(AC_RE) || []) {
      if (!aids.includes(ac)) problems.push(`${tasksRel}:${i + 1} ${tid} references unknown ${ac}`);
      coveredAcs.add(ac);
    }
    if (mark === " " && /^Implemented\b/.test(status || "")) {
      problems.push(`${tasksRel}:${i + 1} ${tid} is unchecked but spec is Implemented`);
    }
  }
  if (taskCount === 0) problems.push(`${tasksRel} has no "- [ ] T### ..." task lines`);
  for (const fid of fids) {
    if (!covered.has(fid)) problems.push(`${tasksRel} has no task for ${fid}`);
  }
  for (const aid of aids) {
    if (!coveredAcs.has(aid)) problems.push(`${tasksRel} has no task covering ${aid}`);
  }
}

function lintNewSpecRules(root, dirRel, specRel, metaText, problems) {
  const created = readCreated(metaText);
  if (!created || created <= NEW_RULES_CUTOFF) return;
  const surfaces = readMetaLine(metaText, "Surfaces");
  if (!surfaces) {
    problems.push(
      `${specRel} is created after ${NEW_RULES_CUTOFF} and needs a **Surfaces**: line (or "none (internal, why)")`,
    );
  } else if (!SURFACES_EXEMPT.test(surfaces)) {
    const acceptance = (splitSections(metaText).get("acceptance criteria") || []).join("\n");
    const journey = acceptance
      .split(/\n(?=\s*[-*]\s+\*\*AC-\d+)/)
      .some((block) => /\bjourney\b/i.test(block));
    if (!journey) {
      problems.push(
        `${specRel} is user-facing and needs at least one Journey AC (e.g. "AC-001 (Journey, FR-001)")`,
      );
    }
    const visual = readMetaLine(metaText, "Visual evidence");
    const noUiVisual = Boolean(visual && NO_UI_VISUAL_EXEMPT.test(visual));
    if (!visual) {
      problems.push(
        `${specRel} is user-facing and needs a **Visual evidence**: line naming a tracked screenshot under specs/ (or "none (no UI, why)")`,
      );
    } else if (!noUiVisual) {
      const paths = visual.match(/specs\/[^\s`),]+\.(?:png|jpe?g|webp)/gi) || [];
      if (paths.length === 0) {
        problems.push(
          `${specRel} **Visual evidence** must name a tracked PNG/JPG/WebP under specs/ or "none (no UI, why)"`,
        );
      }
      for (const rel of paths) {
        if (!isTrackedFile(root, rel)) {
          problems.push(
            `${specRel} **Visual evidence** path is missing or untracked: ${rel}`,
          );
        }
      }
    }
    if (!noUiVisual) {
      const distinct = readMetaLine(metaText, "Distinct from");
      const distinctProse = /\bdistinct from\b[^\n]+\bby\b/i.test(metaText);
      if (!distinct && !distinctProse) {
        problems.push(
          `${specRel} is user-facing and needs a "Distinct from X by Y" line`,
        );
      } else if (distinct && !/\bby\s+\S/i.test(distinct)) {
        problems.push(
          `${specRel} **Distinct from** must say how it differs ("... by ...")`,
        );
      }
    }
  }
  const defaultState = readMetaLine(metaText, "Default state");
  if (!defaultState || isPlaceholder(defaultState)) {
    problems.push(
      `${specRel} is created after ${NEW_RULES_CUTOFF} and needs a **Default state**: line`,
    );
  } else if (DEFAULT_OFF_RE.test(defaultState)) {
    const ownerDecision = readMetaLine(metaText, "Owner decision");
    const handTest = readMetaLine(metaText, "Hand-test");
    if (!ownerDecision || isPlaceholder(ownerDecision)) {
      problems.push(
        `${specRel} ships default-off and needs a recorded **Owner decision**: line`,
      );
    }
    if (!handTest || isPlaceholder(handTest) || !/flow\.[\w.-]+/i.test(handTest)) {
      problems.push(
        `${specRel} ships default-off and needs **Hand-test**: instructions naming the flow.* flag`,
      );
    }
  }
}

function lintEscapedDefects(root, problems, rel, abs) {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(abs, "utf8"));
  } catch (err) {
    problems.push(`${rel} is not valid JSON: ${err.message}`);
    return;
  }
  if (!data || !Array.isArray(data.defects)) {
    problems.push(`${rel} must be an object with a "defects" array`);
    return;
  }
  const ids = new Set();
  data.defects.forEach((entry, index) => {
    const where = `${rel} defects[${index}]`;
    if (!entry || typeof entry !== "object") {
      problems.push(`${where} must be an object`);
      return;
    }
    if (typeof entry.id !== "string" || !entry.id.trim()) {
      problems.push(`${where} needs a non-empty id`);
    } else if (ids.has(entry.id)) {
      problems.push(`${where} duplicates id ${entry.id}`);
    } else {
      ids.add(entry.id);
    }
    if (!DEFECT_CLASSIFICATIONS.has(entry.classification)) {
      problems.push(
        `${where} classification must be one of: ${[...DEFECT_CLASSIFICATIONS].join(", ")}`,
      );
    }
    for (const field of ["summary", "spec", "fixLane"]) {
      if (typeof entry[field] !== "string" || !entry[field].trim()) {
        problems.push(`${where} needs a non-empty ${field}`);
      }
    }
    if (typeof entry.spec === "string" && entry.spec.trim()) {
      if (!isTrackedFile(root, entry.spec)) {
        problems.push(`${where} linked spec path does not exist: ${entry.spec}`);
      }
    }
    const tests = Array.isArray(entry.regressionTests)
      ? entry.regressionTests
      : [];
    for (const testPath of tests) {
      if (typeof testPath !== "string" || !isTrackedFile(root, testPath)) {
        problems.push(`${where} linked regression test does not exist: ${testPath}`);
      }
    }
    if (entry.status === "covered") {
      if (tests.length === 0) {
        problems.push(`${where} is covered but lists no regressionTests`);
      }
    } else if (entry.status === "test-pending") {
      if (typeof entry.pendingReason !== "string" || !entry.pendingReason.trim()) {
        problems.push(`${where} is test-pending but has no pendingReason`);
      }
    } else {
      problems.push(`${where} status must be "covered" or "test-pending"`);
    }
  });
}

function lintSpecs(root) {
  const specsDir = path.join(root, "specs");
  if (!fs.existsSync(specsDir)) {
    return { checked: 0, problems: [], advisories: [] };
  }
  const problems = [];
  const advisories = [];
  let checked = 0;
  const baseline = loadUnderstandingBaseline(root, problems);
  const seen = new Map();
  const byNumber = new Map();
  for (const entry of fs.readdirSync(specsDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^\d{3}-/.test(entry.name)) continue;
    const dirRel = `specs/${entry.name}`;
    const number = entry.name.slice(0, 3);
    if (!byNumber.has(number)) byNumber.set(number, []);
    byNumber.get(number).push(dirRel);
    for (const mdRel of textFiles(root, dirRel)) {
      const text = fs.readFileSync(path.join(root, mdRel), "utf8");
      text.split(/\r?\n/).forEach((line, i) => {
        if (line.includes(IGNORE)) return;
        if (TMP_REF.test(line)) {
          problems.push(
            `${mdRel}:${i + 1} references tmp/; durable artifacts must be tracked under specs/`,
          );
        }
      });
    }
    const specRel = `${dirRel}/spec.md`;
    if (!fs.existsSync(path.join(root, specRel))) continue; // reviews and notes without a spec.md
    checked++;
    const specText = fs.readFileSync(path.join(root, specRel), "utf8");
    const metaText = stripFenced(specText);
    const created = readCreated(metaText);
    if (!created) {
      problems.push(`${specRel} needs a **Created**: YYYY-MM-DD line`);
    }
    const status = readStatus(metaText);
    const msg = checkStatus(status);
    if (msg) problems.push(`${specRel} ${msg}`);
    const mockup = readMockup(metaText);
    if (mockup && !isNonPathMockup(mockup)) {
      const mockupNorm = path.posix.normalize(mockup.replace(/\\/g, "/"));
      if (!mockupNorm.startsWith("specs/")) {
        problems.push(`${specRel} **Mockup** must point under specs/ (got "${mockup}")`);
      } else {
        let isFile = false;
        try {
          isFile = fs.statSync(path.join(root, mockupNorm)).isFile();
        } catch {
          isFile = false;
        }
        if (!isFile) problems.push(`${specRel} **Mockup** path does not exist or is not a file: ${mockup}`);
      }
    }
    const workflow = readWorkflow(metaText);
    const understanding =
      workflow === "spec-kit" ? understandingStatus(metaText) : null;
    seen.set(dirRel, { workflow, understanding });
    if (!workflow) {
      problems.push(`${specRel} has no **Workflow** line (spec-kit, mockup-frames or record)`);
    } else if (!WORKFLOWS.includes(workflow)) {
      problems.push(`${specRel} **Workflow** "${workflow}" is not one of: ${WORKFLOWS.join(", ")}`);
    } else if (workflow === "spec-kit") {
      if (!baseline.paths.has(dirRel)) {
        if (!understanding.present) {
          problems.push(`${specRel} is spec-kit but has no "## Understanding" section`);
        } else if (!understanding.concrete) {
          problems.push(
            `${specRel} has an empty or placeholder "## Understanding" section; record the owner's confirmed paraphrase`,
          );
        }
      }
      lintSpecKit(root, dirRel, specText, status, problems);
      if (
        created &&
        created > NEW_RULES_CUTOFF &&
        !/^Draft\b/.test(status || "") &&
        !fs.existsSync(path.join(root, dirRel, "spec-review.md"))
      ) {
        advisories.push(
          `${specRel} has no spec-review.md (advisory; dispatch flow-spec-reviewer before implementation)`,
        );
      }
    } else if (workflow === "mockup-frames") {
      if (!/^##\s+Frame requirements\s*$/m.test(specText)) {
        problems.push(`${specRel} is mockup-frames but has no "## Frame requirements" section`);
      }
    }
    lintNewSpecRules(root, dirRel, specRel, metaText, problems);
  }
  const escapedAbs = path.join(root, ESCAPED_DEFECTS);
  if (fs.existsSync(escapedAbs)) {
    lintEscapedDefects(root, problems, ESCAPED_DEFECTS, escapedAbs);
  } else if (fs.existsSync(path.join(root, ".git"))) {
    problems.push(`${ESCAPED_DEFECTS} is missing`);
  }
  for (const entry of baseline.entries) {
    const info = seen.get(entry);
    if (!info) {
      problems.push(`${UNDERSTANDING_BASELINE} entry ${entry} is missing ${entry}/spec.md`);
    } else if (info.workflow !== "spec-kit") {
      problems.push(`${UNDERSTANDING_BASELINE} entry ${entry} is not a spec-kit spec`);
    } else if (info.understanding?.present && info.understanding.concrete) {
      problems.push(
        `${UNDERSTANDING_BASELINE} entry ${entry} is stale: its Understanding is concrete; remove it`,
      );
    }
  }
  for (const [number, dirs] of [...byNumber].sort(([a], [b]) => a.localeCompare(b))) {
    if (dirs.length > 1) {
      problems.push(
        `duplicate spec number ${number}: ${dirs.slice().sort().join(", ")}`,
      );
    }
  }
  return { checked, problems, advisories };
}

function main() {
  const root = process.env.LINT_SPECS_ROOT ? path.resolve(process.env.LINT_SPECS_ROOT) : path.join(__dirname, "..", "..");
  const { checked, problems, advisories = [] } = lintSpecs(root);
  if (problems.length > 0) {
    for (const p of problems) console.error(`lint:specs  ${p}`);
    console.error(`\n${problems.length} spec problem(s). See harness/docs/WORKFLOW.md § Spec lifecycle.`);
    process.exit(1);
  }
  for (const a of advisories) console.log(`lint:specs  advisory: ${a}`);
  console.log(`lint:specs  OK (${checked} specs)`);
}

if (require.main === module) main();

module.exports = {
  lintSpecs,
  checkStatus,
  readStatus,
  readMockup,
  readWorkflow,
  readCreated,
  lintEscapedDefects,
  ALLOWED,
  WORKFLOWS,
  NEW_RULES_CUTOFF,
};
