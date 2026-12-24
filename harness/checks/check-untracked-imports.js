#!/usr/bin/env node
/**
 * harness/checks/check-untracked-imports.js
 *
 * Fails when a file git tracks imports a relative path that resolves to a
 * file git does not track: the commit would build locally and break for
 * everyone else (spec 145 AC 11; the develop-red cause in reassessment
 * § 4.3). "Tracked" means in the index, so a staged file counts. A
 * git-ignored target (build output such as `*.generated.css`) is meant to
 * be untracked and is not reported. Imports that resolve to no file, and
 * package imports, are left to tsc and knip.
 *
 * Run from anywhere inside the repository (the pre-commit hook runs it).
 * Exit 1 names the importing file and the untracked target.
 */

"use strict";

const path = require("path");
const { spawnSync } = require("child_process");
const { resolvedImports, SOURCE_EXTS } = require("../lib/importGraph");

function git(args, cwd) {
  const res = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (res.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${res.stderr.trim()}`);
  }
  return res.stdout;
}

function findUntrackedImports(cwd) {
  const top = git(["rev-parse", "--show-toplevel"], cwd).trim();
  const list = (args) =>
    git(["ls-files", "-z", ...args], top)
      .split("\0")
      .filter(Boolean);
  const tracked = new Set(list([]));
  const untracked = new Set(list(["--others", "--exclude-standard"]));
  const toRel = (abs) => path.relative(top, abs).split(path.sep).join("/");
  const problems = [];
  for (const file of tracked) {
    if (!SOURCE_EXTS.some((e) => file.endsWith(e))) continue;
    if (file.split("/").includes("node_modules")) continue;
    const abs = path.join(top, file);
    let imports;
    try {
      imports = resolvedImports(abs);
    } catch {
      continue; // tracked but deleted in the working tree
    }
    for (const imp of imports) {
      const target = toRel(imp.target);
      if (
        target.startsWith("..") ||
        target.split("/").includes("node_modules")
      ) {
        continue;
      }
      if (untracked.has(target))
        problems.push({ file, spec: imp.spec, target });
    }
  }
  return problems;
}

const problems = findUntrackedImports(process.cwd());
if (problems.length > 0) {
  console.error(
    `\n✗  ${problems.length} tracked file(s) import a file git does not track:\n`,
  );
  for (const p of problems) {
    console.error(`  ${p.file} imports "${p.spec}" -> ${p.target} (untracked)`);
  }
  console.error(
    "\n  git add the imported file, or remove the import.\n" +
      "  Mid-development, `git add -N <file>` (intent-to-add) makes the check pass before staging.\n",
  );
  process.exit(1);
}
console.log("✓  Every relative import of a tracked file is tracked");
