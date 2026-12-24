/**
 * harness/lib/repoFiles.js
 *
 * The repository's files as repo-relative, forward-slash paths: tracked plus
 * untracked-but-not-ignored (`git ls-files -co --exclude-standard`), so a
 * file you just created counts and an ignored one (dist/, local skills under
 * .opencode/) does not. Outside a git checkout (test fixtures) it walks the
 * tree instead, skipping build output.
 */

"use strict";

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const WALK_SKIP = new Set(["node_modules", ".git", "dist", "out", "worktrees"]);

function walk(root, dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!WALK_SKIP.has(entry.name)) walk(root, path.join(dir, entry.name), out);
    } else {
      out.push(path.relative(root, path.join(dir, entry.name)).split(path.sep).join("/"));
    }
  }
}

function isGitToplevel(root) {
  try {
    const top = execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return path.resolve(top) === path.resolve(root);
  } catch {
    return false;
  }
}

/** Every non-ignored file under `root`, repo-relative with forward slashes. */
function listRepoFiles(root) {
  if (isGitToplevel(root)) {
    const out = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
    return out
      .split("\0")
      .filter((f) => f && fs.existsSync(path.join(root, f)) && fs.statSync(path.join(root, f)).isFile());
  }
  const files = [];
  walk(root, root, files);
  return files;
}

module.exports = { listRepoFiles };
