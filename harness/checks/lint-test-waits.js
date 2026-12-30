#!/usr/bin/env node
/**
 * harness/checks/lint-test-waits.js
 *
 * Fails when Jest, Playwright or E2E tests add a fixed time wait
 * (`waitForTimeout`, a non-zero `setTimeout` sleep, or `Atomics.wait`) unless
 * the file and wait signature are allowlisted with an owner and a reason in
 * harness/config/test-wait-allowlist.json. 0 ms `setTimeout` macrotask flushes
 * are not fixed sleeps and are ignored.
 *
 * Run: node harness/checks/lint-test-waits.js (npm run lint:test-waits)
 * Env: LINT_TEST_WAITS_ROOT  scan a different root (tests)
 */
"use strict";

const fs = require("fs");
const path = require("path");

const ROOTS = ["src/__tests__", "harness/tests"];
const EXCLUDE = [/^src\/__tests__\/playwright\/harness\//, /node_modules/];
const ALLOWLIST = "harness/config/test-wait-allowlist.json";
const EXT_RE = /\.(ts|tsx|js|mjs|jsx)$/;

function matchCall(text, openIndex) {
  let depth = 0;
  let quote = null;
  let esc = false;
  for (let i = openIndex; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      quote = c;
      continue;
    }
    if (c === "(") depth++;
    else if (c === ")") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return text.length - 1;
}

function splitArgs(inner) {
  const args = [];
  let depth = 0;
  let quote = null;
  let esc = false;
  let start = 0;
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i];
    if (quote) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      quote = c;
      continue;
    }
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth--;
    else if (c === "," && depth === 0) {
      args.push(inner.slice(start, i));
      start = i + 1;
    }
  }
  args.push(inner.slice(start));
  return args.map((a) => a.trim());
}

function delayOf(raw) {
  if (raw === undefined) return "0";
  const value = raw.trim();
  return /^\d[\d_]*$/.test(value) ? value.replace(/_/g, "") : value;
}

/** Fixed waits in one source string: [{ line, kind, delay, key }]. */
function scanText(text) {
  const lineAt = (idx) => text.slice(0, idx).split(/\r?\n/).length;
  const rows = [];
  for (const m of text.matchAll(/(?:\.|\b)waitForTimeout\s*\(/g)) {
    const open = text.indexOf("(", m.index);
    const end = matchCall(text, open);
    const delay = delayOf(text.slice(open + 1, end));
    rows.push({
      line: lineAt(m.index),
      kind: "waitForTimeout",
      delay,
      key: `waitForTimeout:${delay}`,
    });
  }
  for (const m of text.matchAll(/\bsetTimeout\s*\(/g)) {
    const before = text.slice(Math.max(0, m.index - 20), m.index);
    if (/(?:jest|test)\.$/.test(before)) continue;
    const open = text.indexOf("(", m.index);
    const end = matchCall(text, open);
    const args = splitArgs(text.slice(open + 1, end));
    if (args.length < 2) continue;
    const delay = delayOf(args[1]);
    if (delay === "0") continue;
    rows.push({
      line: lineAt(m.index),
      kind: "setTimeout",
      delay,
      key: `setTimeout:${delay}`,
    });
  }
  for (const m of text.matchAll(/Atomics\.wait\s*\(/g)) {
    const open = text.indexOf("(", m.index);
    const end = matchCall(text, open);
    const args = splitArgs(text.slice(open + 1, end));
    const delay = delayOf(args[3]);
    rows.push({
      line: lineAt(m.index),
      kind: "Atomics.wait",
      delay,
      key: `Atomics.wait:${delay}`,
    });
  }
  return rows;
}

function walk(root, rel, out) {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) return;
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    const child = `${rel}/${entry.name}`;
    if (EXCLUDE.some((rx) => rx.test(child))) continue;
    if (entry.isDirectory()) walk(root, child, out);
    else if (EXT_RE.test(entry.name)) out.push(child);
  }
}

function loadAllowlist(root) {
  const file = path.join(root, ALLOWLIST);
  if (!fs.existsSync(file)) return new Map();
  const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  return new Map((parsed.entries ?? []).map((e) => [e.file, e]));
}

function check(root) {
  const files = [];
  for (const dir of ROOTS) walk(root, dir, files);
  files.sort();
  const allowlist = loadAllowlist(root);
  const violations = [];
  const seen = new Map();
  for (const rel of files) {
    const text = fs.readFileSync(path.join(root, rel), "utf8");
    const rows = scanText(text);
    if (rows.length === 0) continue;
    const entry = allowlist.get(rel);
    for (const row of rows) {
      const id = `${rel}|${row.key}`;
      seen.set(id, (seen.get(id) ?? 0) + 1);
      const allowed = entry?.allowed?.[row.key] ?? 0;
      if (!entry) {
        violations.push({ rel, line: row.line, key: row.key, why: "not allowlisted" });
      } else if (!entry.owner || !entry.reason) {
        violations.push({ rel, line: row.line, key: row.key, why: "allowlist entry needs owner and reason" });
      } else if (seen.get(id) > allowed) {
        violations.push({ rel, line: row.line, key: row.key, why: `allowlisted ${allowed}, found more` });
      }
    }
  }
  for (const [rel, entry] of allowlist) {
    if (!entry.owner || !entry.reason) {
      violations.push({ rel, line: 0, key: "*", why: "allowlist entry needs owner and reason" });
    }
    for (const [key, count] of Object.entries(entry.allowed ?? {})) {
      const actual = seen.get(`${rel}|${key}`) ?? 0;
      if (actual !== count) {
        violations.push({ rel, line: 0, key, why: `stale allowlist: allowed ${count}, found ${actual}` });
      }
    }
  }
  return violations;
}

function main() {
  const root = process.env.LINT_TEST_WAITS_ROOT || process.cwd();
  const violations = check(root);
  if (violations.length > 0) {
    console.error(
      `\n✗ lint:test-waits: ${violations.length} fixed test wait(s) not allowlisted with owner + reason:\n`,
    );
    for (const v of violations) {
      const at = v.line > 0 ? `${v.rel}:${v.line}` : v.rel;
      console.error(`  ${at}  ${v.key}  (${v.why})`);
    }
    console.error(
      "\n  Replace the wait with a condition/event wait, or add the file + key count to\n" +
        `  ${ALLOWLIST} with owner and reason.\n`,
    );
    process.exit(1);
  }
  console.log("✓ Test waits: every fixed sleep is allowlisted with owner + reason");
}

module.exports = { scanText, check };

if (require.main === module) main();
