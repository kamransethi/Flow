#!/usr/bin/env node
/**
 * What changed since the last docs refresh (flow-docs skill, Phase 0 and 1).
 * Reports contributed commands, tools and settings the docs don't mention,
 * changed pages and capture groups, and the CHANGELOG state.
 *
 *   node harness/bin/docs-delta.js --since <sha>   report since a commit
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const d = require("../lib/docsDelta");

const ROOT = path.resolve(__dirname, "../..");
const git = (...args) =>
  execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
const lines = (s) => s.split("\n").filter(Boolean);
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const walk = (dir, keep) =>
  fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = path.join(dir, e.name);
    if (e.isDirectory())
      return ["node_modules", ".vitepress", "public"].includes(e.name)
        ? []
        : walk(rel, keep);
    return keep(rel) ? [rel] : [];
  });

const args = process.argv.slice(2);
const head = git("rev-parse", "--short=8", "HEAD");

const sinceIdx = args.indexOf("--since");
const since = sinceIdx >= 0 ? args[sinceIdx + 1] : undefined;
if (!since) throw new Error("Pass --since <sha>.");
const sinceDate = git("show", "-s", "--format=%cs", since);

const pkgAt = (rev, file) => JSON.parse(git("show", `${rev}:${file}`));
const names = (rev) =>
  d.contributedNames(
    pkgAt(rev, "package.json"),
    pkgAt(rev, "package.nls.json"),
  );
const diff = d.diffNames(names(since), names("HEAD"));
const pages = walk(
  "docs/site",
  (f) => f.endsWith(".md") && !f.includes("10.releases"),
);
const docsText = pages.map(read).join("\n");

const specs = [];
const changed = lines(git("diff", "--name-only", `${since}..HEAD`));

const report = d.formatReport({
  since,
  sinceDate,
  head,
  commits: lines(git("log", "--no-merges", "--format=%h %s", `${since}..HEAD`)),
  specs: d.specsSince(specs, sinceDate),
  diff,
  gaps: d.docsGaps(diff, docsText),
  changedDocs: changed
    .filter(
      (f) =>
        f.startsWith("docs/site/") &&
        f.endsWith(".md") &&
        !f.includes("10.releases"),
    )
    .map((f) => f.replace("docs/site/", "")),
  changedGroups: changed
    .filter((f) => f.startsWith("scripts/docs-screenshots/"))
    .map((f) => path.basename(f)),
  uiFiles: changed.filter((f) => /^src\/(webview|features|editor)\//.test(f))
    .length,
  unreleasedEmpty: d.unreleasedEmpty(read("CHANGELOG.md")),
  unrouted: d.unroutedPages(
    pages.map((p) => path.relative("docs/site", p).split(path.sep).join("/")),
    read("docs/site/.vitepress/config.mts"),
  ),
  deck: {
    "tagged releases": lines(git("tag")).length,
    commits: git("rev-list", "--count", "HEAD"),
    "ADRs (docs/adr)": fs
      .readdirSync(path.join(ROOT, "docs/adr"))
      .filter((f) => /^\d{4}-/.test(f)).length,
    "unit test files": walk("src", (f) => /\.test\.(ts|tsx|js)$/.test(f))
      .length,
    "end-to-end specs": walk("src/__tests__/e2e", (f) => f.endsWith(".spec.ts"))
      .length,
  },
});
console.log(report);
