"use strict";
/**
 * Association between a feature worktree and its owning spec folder (ADR 0029).
 * `feature:start` records `{ "spec": "specs/<NNN>-<name>" }` in the worktree's
 * own git directory beside the gate stamp; `feature:finish` reads it and writes
 * the run's cost row to that spec's `cost.md`.
 */

const fs = require("fs");
const path = require("path");
const { git } = require("./worktreeCleanup");

const ASSOCIATION_FILE = "flow-feature.json";
const SPEC_RE = /^specs\/[a-z0-9][a-z0-9-]*$/;

function associationPath(worktree) {
  return path.resolve(
    worktree,
    git(worktree, ["rev-parse", "--git-dir"]),
    ASSOCIATION_FILE,
  );
}

function existsAtRef(root, ref, rel) {
  try {
    git(root, ["cat-file", "-e", `${ref}:${rel}`]);
    return true;
  } catch {
    return false;
  }
}

/** `specs/<NNN>-<slug>` directories on `ref`, or null when git cannot list them. */
function specDirsAtRef(root, ref) {
  try {
    return git(root, ["ls-tree", "-d", "--name-only", ref, "specs/"])
      .split(/\r?\n/)
      .map((line) => line.trim().replace(/\\/g, "/"))
      .filter((line) => /^specs\/\d{3}-[^/]+$/.test(line))
      .map((line) => line.slice("specs/".length))
      .sort();
  } catch {
    return null;
  }
}

/**
 * Normalise and validate a spec folder path (`specs/<NNN>-<name>` or its
 * `spec.md`) under `root`; returns null for an empty value and throws for a
 * malformed path or a missing spec file. With `ref`, existence is checked in
 * that git ref instead of the working tree.
 */
function normalizeSpecDir(root, spec, { ref } = {}) {
  if (spec === undefined || spec === null || String(spec).trim() === "")
    return null;
  let rel = String(spec).trim().replace(/\\/g, "/").replace(/\/+$/, "");
  if (rel.endsWith("/spec.md")) rel = rel.slice(0, -"/spec.md".length);
  rel = path.posix.normalize(rel);
  if (!SPEC_RE.test(rel)) {
    throw new Error(
      `--spec must name a spec folder under specs/ (got "${spec}")`,
    );
  }
  const exists = ref
    ? existsAtRef(root, ref, `${rel}/spec.md`)
    : fs.existsSync(path.join(root, rel, "spec.md"));
  if (!exists) {
    throw new Error(
      `${rel}/spec.md does not exist${ref ? ` at ${ref}` : ` in ${root}`}; ${ref ? `commit it on ${ref}` : "create it"} with npm run spec:new -- <name>`,
    );
  }
  return rel;
}

/** The spec folder whose slug matches one of `names`, or null. */
function findMatchingSpec(root, names, { ref } = {}) {
  let dirs;
  if (ref) {
    dirs = specDirsAtRef(root, ref) || [];
  } else {
    const specsDir = path.join(root, "specs");
    if (!fs.existsSync(specsDir)) return null;
    dirs = fs
      .readdirSync(specsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && /^\d{3}-/.test(entry.name))
      .map((entry) => entry.name)
      .sort();
  }
  for (const name of names) {
    if (!name) continue;
    const slug = String(name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    if (!slug) continue;
    const match = dirs.find((dir) => dir.replace(/^\d{3}-/, "") === slug);
    if (match) return `specs/${match}`;
  }
  return null;
}

function readSpecAssociation(worktree) {
  try {
    const file = associationPath(worktree);
    if (!fs.existsSync(file)) return null;
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return typeof data.spec === "string" && SPEC_RE.test(data.spec)
      ? data.spec
      : null;
  } catch {
    return null;
  }
}

function writeSpecAssociation(worktree, spec) {
  const file = associationPath(worktree);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({ spec }, null, 2)}\n`);
  return file;
}

module.exports = {
  ASSOCIATION_FILE,
  SPEC_RE,
  associationPath,
  normalizeSpecDir,
  findMatchingSpec,
  readSpecAssociation,
  writeSpecAssociation,
};
