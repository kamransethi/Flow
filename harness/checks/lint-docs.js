#!/usr/bin/env node
/**
 * harness/checks/lint-docs.js
 *
 * Fails when the agent guidance points at something that does not exist.
 * Scans AGENTS.md, harness/docs/*.md, the repo's own skills under
 * .agents/skills/ and the dogfood copies under .opencode/skills/ (third-party
 * skills listed in skills-lock.json and upstream Spec Kit-generated skills
 * are skipped) and .github/copilot-instructions.md.
 *
 * Checks, outside fenced code blocks:
 *   path      an inline-code path must resolve. `src/…`, `docs/…`, `harness/…`, `scripts/…`,
 *             `specs/…`, `.github/…`, `.opencode/…`, `.agents/…`, `.specify/…`
 *             resolve from the repo root; a shorter path with a file extension
 *             (`core/logger.ts`) must be the tail of some repo file; a bare
 *             source file name (`editorState.ts`) must exist somewhere.
 *             Globs (`*`, `**`, `{a,b}`), `<placeholder>` segments and a
 *             `:line` / `:line-line` suffix are understood.
 *   section   `FILE.md § Section` must name a heading of FILE.md (prefix match;
 *             `§ 8.1` matches the heading numbered 8.1).
 *   link      a relative Markdown link must resolve, and its `#anchor` must
 *             be a heading slug of the target.
 *
 * Intentional references to paths that don't exist (yet): put
 * `<!-- lint-docs-ignore -->` on the line, or wrap lines in
 * `<!-- lint-docs-ignore-start -->` … `<!-- lint-docs-ignore-end -->`.
 *
 * Run:  node harness/checks/lint-docs.js        (npm run lint:docs, part of lint:all)
 * Env:  LINT_DOCS_ROOT  scan a different root (tests)
 */

"use strict";

const fs = require("fs");
const path = require("path");
const { listRepoFiles } = require("../lib/repoFiles");

const ROOTED = ["src/", "docs/", "harness/", "scripts/", "specs/", ".github/", ".opencode/", ".agents/", ".specify/"];
/** Generated or machine-local locations; never in the repo. */
const NOT_IN_REPO = /(?:^|\/)(?:dist|out|node_modules|releases|test-output|\.vscode-test|worktrees)(?:\/|$)/;
/** Bare file names are checked for TypeScript only; `x.js` / `x.css` are often packages or build output. */
const SOURCE_EXT = /\.(ts|tsx)$/;
const ANY_EXT = /\.(ts|tsx|js|mjs|cjs|css|json|md|html|ps1|sh|yml|yaml)$/;

// ── Which files are agent guidance ───────────────────────────────────────

function thirdPartySkills(root) {
  const lock = path.join(root, "skills-lock.json");
  if (!fs.existsSync(lock)) return new Set();
  try {
    return new Set(Object.keys(JSON.parse(fs.readFileSync(lock, "utf8")).skills || {}));
  } catch {
    return new Set();
  }
}

/** Skills the extension generates (frontmatter `generated-by:`) teach user-document syntax, not repo paths. */
function isGenerated(root, file) {
  const head = fs.readFileSync(path.join(root, file), "utf8").slice(0, 600);
  return /^---[\s\S]*?\n\s*generated-by:/.test(head);
}

/** Upstream Spec Kit skills are CLI-managed; their templates may name example paths. */
function isUpstreamSkill(root, file) {
  if (!/^\.agents\/skills\/[^/]+\/.+\.md$/.test(file)) return false;
  const head = fs.readFileSync(path.join(root, file), "utf8").slice(0, 600);
  return /^---[\s\S]*?\n\s*author:\s*"?(?:spec-kit-core|github-spec-kit)"?\s*$/m.test(head);
}

function isGuidance(root, file, vendored) {
  if (["AGENTS.md", ".github/copilot-instructions.md"].includes(file)) {
    return true;
  }
  if (/^harness\/(docs\/[^/]+|README|HARNESS|state\/STATE)\.md$/.test(file)) return true;
  if (/^docs\/adr\/[^/]+\.md$/.test(file)) return true;
  if (/^specs\/[^/]+\/.+\.md$/.test(file)) return true;
  const skill = /^\.(?:opencode|agents)\/skills\/([^/]+)\/.+\.md$/.exec(file);
  if (!skill || vendored.has(skill[1])) return false;
  return !isUpstreamSkill(root, file);
}

function packageScripts(root) {
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(root, "package.json"), "utf8"),
    );
    return pkg.scripts ?? {};
  } catch {
    return {};
  }
}

// ── Markdown helpers ─────────────────────────────────────────────────────

function fenceOpen(line) {
  const m = /^\s*(`{3,}|~{3,})/.exec(line);
  return m ? { char: m[1][0], length: m[1].length } : null;
}

function fenceClose(line, fence) {
  const m = /^\s*(`{3,}|~{3,})\s*$/.exec(line);
  return Boolean(m && m[1][0] === fence.char && m[1].length >= fence.length);
}

/** Lines with fenced code and ignored regions blanked (line numbers kept). */
function scannableLines(text) {
  const lines = text.split(/\r?\n/);
  let fence = null;
  let ignoring = false;
  return lines.map((line) => {
    const open = fenceOpen(line);
    if (fence) {
      if (open && fenceClose(line, fence)) fence = null;
      return "";
    }
    if (open) {
      fence = open;
      return "";
    }
    if (line.includes("<!-- lint-docs-ignore-start -->")) {
      ignoring = true;
      return "";
    }
    if (line.includes("<!-- lint-docs-ignore-end -->")) {
      ignoring = false;
      return "";
    }
    if (ignoring || line.includes("<!-- lint-docs-ignore -->")) return "";
    return line;
  });
}

function headingsOf(text) {
  const out = [];
  let fence = null;
  for (const line of text.split(/\r?\n/)) {
    const open = fenceOpen(line);
    if (fence) {
      if (open && fenceClose(line, fence)) fence = null;
      continue;
    }
    if (open) {
      fence = open;
      continue;
    }
    const h = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (h) out.push(h[1]);
  }
  return out;
}

/** GitHub's heading anchor: lowercase, punctuation dropped, spaces to hyphens. */
function slug(heading) {
  return heading
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/ /g, "-");
}

function slugsOf(text) {
  const seen = new Map();
  const out = new Set();
  for (const h of headingsOf(text)) {
    const base = slug(h);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    out.add(n === 0 ? base : `${base}-${n}`);
  }
  return out;
}

const normalize = (s) =>
  s
    .replace(/[`*"“”]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const words = (s) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const startsWithWords = (a, b) => b.length > 0 && b.length <= a.length && b.every((w, i) => a[i] === w);

/**
 * True when `section` names a heading. The pointer may run on into prose
 * ("§ Logging, then …") or abbreviate the heading ("§ Verification gates" for
 * "Verification gates — run before saying done"); `§ 8.1` matches by number.
 */
function sectionExists(headings, section) {
  const want = normalize(section);
  if (!want) return false;
  const num = /^(\d+(?:\.\d+)*)(?!\d)/.exec(want);
  // The pointer as written, cut at the end of its sentence or clause.
  const cut = words(want.split(/\.(?:\s|$)|[;(]/)[0]);
  const all = words(want);
  return headings.some((h) => {
    const have = normalize(h);
    if (num) {
      const hn = /^(\d+(?:\.\d+)*)/.exec(have);
      return Boolean(hn && hn[1] === num[1]);
    }
    const hw = words(have);
    return startsWithWords(all, hw) || startsWithWords(hw, cut);
  });
}

// ── Path resolution ──────────────────────────────────────────────────────

function globToRegex(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") {
      i++;
      if (glob[i + 1] === "/") {
        i++;
        re += "(?:.*/)?";
      } else re += ".*";
    } else if (c === "*") re += "[^/]*";
    else if (c === "<") {
      const close = glob.indexOf(">", i);
      if (close < 0) re += "<";
      else {
        re += "[^/]+";
        i = close;
      }
    } else if (c === "{") {
      const close = glob.indexOf("}", i);
      if (close < 0) re += "\\{";
      else {
        const alts = glob
          .slice(i + 1, close)
          .split(",")
          .map((a) => a.trim().replace(/[.+^$()|[\]\\?]/g, "\\$&").replace(/\*/g, "[^/]*"));
        re += `(?:${alts.join("|")})`;
        i = close;
      }
    } else re += c.replace(/[.+^$()|[\]\\?]/g, "\\$&");
  }
  return re;
}

/** `src/webview/features/X`, `harness/docs/X.md`: a lone capital letter segment is a placeholder. */
function placeholders(token) {
  return token.replace(/(^|\/)[A-Z](?=$|[/.])/g, "$1<x>");
}

/** The path-like token of an inline code span, or null if it isn't one. */
function pathToken(span, root) {
  // `specs/<NNN>/{spec.md, plan.md}`: no spaces inside braces.
  let t = span.trim().replace(/\{([^}]*)\}/g, (_, inner) => `{${inner.replace(/\s+/g, "")}}`);
  if (/\s/.test(t)) {
    // `src/a.ts (b)`: the leading token, unless it's prose or a command.
    const first = t.split(/\s+/)[0];
    if (!first.includes("/") && !ANY_EXT.test(first)) return null;
    t = first;
  }
  t = t.replace(/[,;.)]+$/, "").replace(/:\d+(?:-\d+)?(?::\d+)?$/, "");
  if (!t || /^(https?:|mailto:|~|\$|@|--|#|\/|\.\.?\/)/.test(t) || t.includes("://")) return null;
  if (/[()=;'"]/.test(t)) return null;
  if (NOT_IN_REPO.test(t)) return null;
  // `sql.js/dist/…`: inside an npm package, not the repo.
  const first = t.split("/")[0];
  if (root && t.includes("/") && fs.existsSync(path.join(root, "node_modules", first))) return null;
  if (ROOTED.some((p) => t.startsWith(p))) return { kind: "rooted", token: t };
  if (t.startsWith(".")) return null;
  if (t.includes("/") && ANY_EXT.test(t)) return { kind: "tail", token: t };
  if (!t.includes("/") && SOURCE_EXT.test(t) && !t.startsWith("*")) return { kind: "name", token: t };
  return null;
}

function resolves(ref, files) {
  const { kind, token } = ref;
  const dirOnly = token.endsWith("/");
  const body = globToRegex(placeholders(dirOnly ? token.slice(0, -1) : token));
  let re;
  if (kind === "rooted") re = new RegExp(`^${body}(?:/.*)?$`);
  else if (kind === "tail") re = new RegExp(`(?:^|/)${body}$`);
  else re = new RegExp(`(?:^|/)${body}$`);
  return files.some((f) => re.test(f));
}

// ── Checks ───────────────────────────────────────────────────────────────

function resolveDoc(root, fromFile, target, fileSet) {
  const candidates = target.includes("/")
    ? [target, path.posix.join(path.posix.dirname(fromFile), target)]
    : [
        path.posix.join(path.posix.dirname(fromFile), target),
        `harness/docs/${target}`,
        target,
        `docs/adr/${target}`,
      ];
  return candidates.map((c) => path.posix.normalize(c)).find((c) => fileSet.has(c)) ?? null;
}

function lintFile(root, file, files, fileSet, readCache, scripts) {
  const problems = [];
  const read = (f) => {
    if (!readCache.has(f)) readCache.set(f, fs.readFileSync(path.join(root, f), "utf8"));
    return readCache.get(f);
  };
  const lines = scannableLines(read(file));
  const report = (i, msg) => problems.push(`${file}:${i + 1}  ${msg}`);

  lines.forEach((line, i) => {
    if (!line) return;
    // Inline-code paths (links are checked below, so skip spans inside [..](..)).
    for (const m of line.matchAll(/`([^`]+)`/g)) {
      const span = m[1].replace(/\\/g, "/");
      const ref = pathToken(span, root);
      if (ref && !resolves(ref, files)) report(i, `path \`${ref.token}\` does not exist`);
      for (const cmd of span.matchAll(/\bnpm run ([\w:-]+)\b/g)) {
        if (!(cmd[1] in scripts)) {
          report(i, `npm script "${cmd[1]}" does not exist in package.json`);
        }
      }
      for (const cmd of span.matchAll(/\bnode\s+(?:--[\w-]+\s+)*([A-Za-z0-9_.\/-]+\.[cm]?js)\b/g)) {
        const token = cmd[1].replace(/[,;.)]+$/, "");
        if (NOT_IN_REPO.test(token)) continue;
        if (!resolves({ kind: ROOTED.some((p) => token.startsWith(p)) ? "rooted" : "tail", token }, files)) {
          report(i, `node script \`${token}\` does not exist`);
        }
      }
    }
    // Relative Markdown links.
    for (const m of line.replace(/`[^`]*`/g, "").matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      const target = m[1];
      if (/^[a-z]+:/i.test(target)) continue;
      const [rawPath, anchor] = target.split("#");
      let decodedPath = rawPath;
      try {
        decodedPath = decodeURI(rawPath);
      } catch {
        report(i, `link target ${rawPath} is malformed`);
        continue;
      }
      const linked = rawPath
        ? path.posix.normalize(path.posix.join(path.posix.dirname(file), decodedPath))
        : file;
      if (rawPath && !fileSet.has(linked) && !files.some((f) => f.startsWith(`${linked.replace(/\/$/, "")}/`))) {
        report(i, `link target ${rawPath} does not exist`);
        continue;
      }
      if (anchor && linked.endsWith(".md") && fileSet.has(linked) && !slugsOf(read(linked)).has(anchor)) {
        report(i, `link anchor #${anchor} is not a heading of ${linked}`);
      }
    }
  });

  // `FILE.md § Section`, allowing the pointer to wrap onto the next line.
  const joined = lines.join("\n").replace(/\n\s*§/g, " §").replace(/§\s*\n\s*/g, "§ ");
  const lineOf = (offset) => joined.slice(0, offset).split("\n").length - 1;
  const re = /([\w./-]+\.md)`?(?:\]\([^)]*\))?`?\s*§\s*([^`|\n]+)/g;
  for (const m of joined.matchAll(re)) {
    const target = resolveDoc(root, file, m[1], fileSet);
    if (!target) {
      problems.push(`${file}:${lineOf(m.index) + 1}  section pointer to missing file ${m[1]}`);
      continue;
    }
    if (!sectionExists(headingsOf(read(target)), m[2])) {
      problems.push(`${file}:${lineOf(m.index) + 1}  "${m[1]} § ${m[2].trim().slice(0, 60)}" names no heading in ${target}`);
    }
  }
  return problems;
}

function lintDocs(root) {
  const files = listRepoFiles(root);
  const fileSet = new Set(files);
  const vendored = thirdPartySkills(root);
  const cache = new Map();
  const scripts = packageScripts(root);
  const guidance = files.filter((f) => isGuidance(root, f, vendored) && !isGenerated(root, f)).sort();
  const problems = guidance.flatMap((f) => lintFile(root, f, files, fileSet, cache, scripts));
  return { checked: guidance.length, problems };
}

function main() {
  const root = process.env.LINT_DOCS_ROOT ? path.resolve(process.env.LINT_DOCS_ROOT) : path.join(__dirname, "..", "..");
  const { checked, problems } = lintDocs(root);
  if (problems.length > 0) {
    for (const p of problems) console.error(`lint:docs  ${p}`);
    console.error(
      `\n${problems.length} broken reference(s) in agent guidance. Fix the pointer, or mark an intentional future path with <!-- lint-docs-ignore -->.`,
    );
    process.exit(1);
  }
  console.log(`lint:docs  OK (${checked} files)`);
}

if (require.main === module) main();

module.exports = { lintDocs, pathToken, globToRegex, sectionExists, slug };
