#!/usr/bin/env node
/**
 * Points git at the tracked hooks in harness/githooks/ (core.hooksPath).
 * Runs from the npm `prepare` script. A relative hooksPath resolves against
 * each worktree's own root, so every worktree runs the hooks of its own
 * checkout and an installed copy can never go stale. Removes the copies an
 * older version of this script left in .git/hooks.
 *
 * Usage: node harness/bin/install-git-hooks.js
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const projectRoot = path.resolve(__dirname, "..", "..");
const HOOKS_DIR = "harness/githooks";
const hooksSource = path.join(projectRoot, HOOKS_DIR);

function git(args) {
  return execFileSync("git", args, {
    cwd: projectRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}

let commonDir;
try {
  commonDir = path.resolve(
    projectRoot,
    git(["rev-parse", "--git-common-dir"]),
  );
} catch {
  // Not a git checkout (e.g. installed from a tarball): nothing to do.
  console.log("Skipping git hook install: not a git repository.");
  process.exit(0);
}

if (!fs.existsSync(hooksSource)) {
  console.error(`Error: hooks directory not found: ${hooksSource}`);
  process.exit(1);
}

const hooks = fs
  .readdirSync(hooksSource)
  .filter((name) => fs.statSync(path.join(hooksSource, name)).isFile());
for (const name of hooks) fs.chmodSync(path.join(hooksSource, name), 0o755);

git(["config", "core.hooksPath", HOOKS_DIR]);

// Stale copies from the copy-based installer would shadow nothing now, but
// they mislead anyone reading .git/hooks; remove only identical-named ones.
for (const name of hooks) {
  const stale = path.join(commonDir, "hooks", name);
  if (fs.existsSync(stale)) fs.rmSync(stale);
}

console.log(`Git hooks: core.hooksPath=${HOOKS_DIR} (${hooks.join(", ")})`);
