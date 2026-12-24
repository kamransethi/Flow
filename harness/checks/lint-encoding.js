#!/usr/bin/env node
/**
 * harness/checks/lint-encoding.js
 *
 * Fails when a changed text file carries encoding corruption (spec 199): a
 * U+FFFD replacement character or a UTF-8 BOM its base version did not have.
 * That is the damage a Windows PowerShell Get-Content/Set-Content round-trip
 * leaves behind (harness/docs/WORKFLOW.md § Code standards).
 *
 * Changed files only, so the 121 pre-existing legacy BOM files stay untouched:
 *   node harness/checks/lint-encoding.js --staged  staged index blobs (pre-commit hook)
 *   node harness/checks/lint-encoding.js           files changed since merge-base with develop
 *
 * Exit 1 names each offending file; exit 0 when clean.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

// Test fixtures that deliberately use U+FFFD as data; widen only for fixtures.
const U_FFFD_ALLOWED = new Set([
  "src/__tests__/extensions/frontmatter/frontmatter.test.ts",
  "src/__tests__/extensions/images/imageEnterSpacing.crashRepro.test.ts",
  "src/__tests__/integration/stressTestRoundTrip.test.ts",
]);

// PDFs and images have no NUL in their first 8 KB, so the heuristic needs help.
const BINARY_EXTS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".pdf",
  ".ttf",
  ".woff",
  ".woff2",
  ".wasm",
  ".zip",
  ".gz",
  ".vsix",
  ".mp4",
  ".mp3",
]);

function git(cwd, args, encoding = "utf8") {
  return spawnSync("git", args, { cwd, encoding });
}

function fail(message) {
  console.error(`✗  lint:encoding: ${message}`);
  process.exit(1);
}

function repoRoot(cwd) {
  const res = git(cwd, ["rev-parse", "--show-toplevel"]);
  if (res.status !== 0) fail("must run inside a git repository.");
  return res.stdout.trim();
}

function isBinary(relPath, buf) {
  return (
    BINARY_EXTS.has(path.extname(relPath).toLowerCase()) ||
    buf.subarray(0, 8000).includes(0)
  );
}

function startsWithBom(buf) {
  return (
    buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf
  );
}

function baseHasBom(root, ref, relPath) {
  const res = git(root, ["show", `${ref}:${relPath}`], "buffer");
  // Absent from the base tree (a new or copied path) counts as no base BOM.
  return res.status === 0 && startsWithBom(res.stdout);
}

/**
 * Parse `git diff -M -z --name-status` into changed paths. A rename keeps its
 * base path in `oldPath` so the BOM comparison reads the pre-rename blob.
 */
function parseNameStatus(out) {
  const tokens = out.split("\0");
  const entries = [];
  for (let i = 0; i < tokens.length;) {
    const status = tokens[i++];
    if (!status) continue;
    if (status.startsWith("R") || status.startsWith("C")) {
      const oldPath = tokens[i++];
      const newPath = tokens[i++];
      if (newPath) entries.push({ path: newPath, oldPath });
    } else {
      const p = tokens[i++];
      if (p) entries.push({ path: p, oldPath: null });
    }
  }
  return entries;
}

function changedFiles(root, staged) {
  let args;
  let ref;
  if (staged) {
    ref = "HEAD";
    args = [
      "diff",
      "--cached",
      "-M",
      "-z",
      "--name-status",
      "--diff-filter=ACMR",
    ];
  } else {
    if (git(root, ["rev-parse", "--verify", "develop^{commit}"]).status !== 0) {
      fail("no local `develop` branch to diff against.");
    }
    const mb = git(root, ["merge-base", "HEAD", "develop"]);
    if (mb.status !== 0) fail("cannot find the merge-base with `develop`.");
    ref = mb.stdout.trim();
    args = ["diff", "-M", "-z", "--name-status", "--diff-filter=ACMR", ref];
  }
  const res = git(root, args);
  if (res.status !== 0) fail(`git ${args[0]} failed: ${res.stderr.trim()}`);
  return { ref, entries: parseNameStatus(res.stdout) };
}

/** The bytes this change would land: the index blob when staged, else the file. */
function readContent(root, relPath, staged) {
  if (staged) {
    const res = git(root, ["show", `:${relPath}`], "buffer");
    return res.status === 0 ? res.stdout : null;
  }
  try {
    return fs.readFileSync(path.join(root, relPath));
  } catch {
    return null; // vanished between diff and read
  }
}

function findProblems(root, staged) {
  const { ref, entries } = changedFiles(root, staged);
  const problems = [];
  for (const { path: relPath, oldPath } of entries) {
    const buf = readContent(root, relPath, staged);
    if (!buf || isBinary(relPath, buf)) continue;
    if (
      buf.toString("utf8").includes("\uFFFD") &&
      !U_FFFD_ALLOWED.has(relPath)
    ) {
      problems.push(`${relPath} contains U+FFFD (corrupted UTF-8)`);
    }
    if (startsWithBom(buf) && !baseHasBom(root, ref, oldPath ?? relPath)) {
      problems.push(
        `${relPath} gained a UTF-8 BOM (its base version had none)`,
      );
    }
  }
  return problems;
}

const root = repoRoot(process.cwd());
const problems = findProblems(root, process.argv.includes("--staged"));
if (problems.length > 0) {
  console.error(
    `\n✗  ${problems.length} encoding problem(s) in changed files:\n`,
  );
  for (const p of problems) console.error(`  ${p}`);
  console.error(
    "\n  Fix: rewrite the file with the edit tool, or .NET [IO.File]::ReadAllText/\n" +
      "       WriteAllText with UTF8Encoding($false); never round-trip tracked\n" +
      "       files through PowerShell Get-Content/Set-Content.\n",
  );
  process.exit(1);
}
console.log("✓  No encoding corruption in changed files");
