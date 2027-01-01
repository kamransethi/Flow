"use strict";
/**
 * Review artifact policy (spec 279): which changed paths require a recorded
 * review, how a `review.md` metadata block is parsed, and whether a block
 * covers the current branch diff. Pure helpers; the git reads live in
 * harness/checks/lint-review.js.
 */

const MANDATORY_TRIGGERS = [
  "src/shared/",
  "harness/",
  ".opencode/agents/",
  "src/editor/webviewShell.ts",
  "src/core/graph/uvRuntime.ts",
  "src/core/graph/diagramCli.ts",
];

const SHA_RE = /^[0-9a-f]{7,40}$/i;
const META_RE = /^-\s+\*\*(Base|Head|Reviewer|Model|Verdict|Owner disposition)\*\*:\s*(.*)$/i;
const KEY_MAP = {
  base: "base",
  head: "head",
  reviewer: "reviewer",
  model: "model",
  verdict: "verdict",
  "owner disposition": "ownerDisposition",
};

function normalizePath(file) {
  return String(file).replace(/\\/g, "/");
}

/** True when a changed path is one of the mandatory review triggers. */
function isMandatoryTrigger(file) {
  const normalized = normalizePath(file);
  return MANDATORY_TRIGGERS.some((trigger) =>
    trigger.endsWith("/")
      ? normalized === trigger.slice(0, -1) || normalized.startsWith(trigger)
      : normalized === trigger,
  );
}

/** True when any changed path requires a recorded implementation review. */
function requiresReview(changedFiles) {
  return (changedFiles || []).some(isMandatoryTrigger);
}

/** Paths that may change after the reviewed Head without invalidating it. */
function allowedAfterReview(file) {
  const normalized = normalizePath(file);
  return normalized.startsWith("specs/") || normalized.startsWith("harness/state/");
}

/**
 * Parse every review metadata block in a `review.md` text. A block starts at
 * a `- **Base**:` line and collects consecutive metadata bullets (blank lines
 * allowed); other content ends the block. Multiple blocks support appended
 * wave-phase sections.
 */
function parseReviewBlocks(text) {
  const blocks = [];
  let current = null;
  for (const line of String(text || "").split(/\r?\n/)) {
    const match = META_RE.exec(line.trim());
    if (match) {
      const key = KEY_MAP[match[1].toLowerCase()];
      if (key === "base" && current) {
        blocks.push(current);
        current = null;
      }
      if (!current) current = {};
      current[key] = match[2].trim();
      continue;
    }
    if (line.trim() === "") continue;
    if (current) {
      blocks.push(current);
      current = null;
    }
  }
  if (current) blocks.push(current);
  return blocks;
}

function isSha(value) {
  return SHA_RE.test(String(value || "").trim());
}

/** True when `base` is the merge-base SHA or a 7+ char prefix of it. */
function baseMatches(base, mergeBase) {
  if (!isSha(base) || !isSha(mergeBase)) return false;
  const b = String(base).toLowerCase();
  const m = String(mergeBase).toLowerCase();
  return m.startsWith(b) || b.startsWith(m);
}

/**
 * Validate one metadata block against the reviewed diff. `changedAfterHead`
 * is the list of paths changed between the block's Head and the current HEAD
 * (empty when Head is HEAD); `headIsAncestor` is false when Head is not an
 * ancestor of the current HEAD.
 */
function validateReviewBlock(block, { mergeBase, headIsAncestor, changedAfterHead }) {
  const problems = [];
  if (!block.base) problems.push("missing Base");
  else if (!baseMatches(block.base, mergeBase)) {
    problems.push(`Base ${block.base} does not match merge-base ${mergeBase}`);
  }
  if (!block.head) problems.push("missing Head");
  else if (!isSha(block.head)) problems.push(`Head ${block.head} is not a commit SHA`);
  else if (!headIsAncestor) {
    problems.push(`Head ${block.head} is not an ancestor of the current HEAD`);
  } else {
    const late = (changedAfterHead || []).filter((file) => !allowedAfterReview(file));
    if (late.length > 0) {
      problems.push(
        `code changed after reviewed Head ${block.head}: ${late.slice(0, 5).join(", ")}`,
      );
    }
  }
  if (!block.reviewer) problems.push("missing Reviewer");
  if (!block.model) problems.push("missing Model");
  const verdict = String(block.verdict || "").trim().toLowerCase();
  if (!verdict) problems.push("missing Verdict");
  else if (verdict === "needs-changes") {
    if (!block.ownerDisposition) {
      problems.push("Verdict needs-changes requires an Owner disposition");
    }
  } else if (verdict !== "pass" && verdict !== "clear") {
    problems.push(`Verdict "${block.verdict}" is not pass or needs-changes`);
  }
  return { ok: problems.length === 0, problems };
}

/** True when a path is a spec review artifact (`specs/<NNN>-<name>/review.md`). */
function isReviewArtifact(file) {
  return /^specs\/\d{3}-[^/]+\/review\.md$/.test(normalizePath(file));
}

module.exports = {
  MANDATORY_TRIGGERS,
  allowedAfterReview,
  baseMatches,
  isMandatoryTrigger,
  isReviewArtifact,
  isSha,
  parseReviewBlocks,
  requiresReview,
  validateReviewBlock,
};
