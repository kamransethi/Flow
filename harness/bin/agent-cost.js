#!/usr/bin/env node
/**
 * Cost of one feature run (ADR 0019), read from OpenCode's local database
 * (~/.local/share/opencode/opencode.db). A session counts toward the branch
 * when its `directory` is the worktree the branch was built in. A session that
 * worked on two features counts in full toward both.
 *
 *   node harness/bin/agent-cost.js                     current branch and worktree
 *   node harness/bin/agent-cost.js --branch feat/x --worktree <path>
 *   node harness/bin/agent-cost.js --record [--spec specs/<NNN>-<name>]
 *                                                      also append a row to the owning spec's cost.md
 *   node harness/bin/agent-cost.js --json
 *
 * Override: FLOW_OPENCODE_DB.
 */
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const cost = require("../lib/agentCost");
const { git } = require("../lib/worktreeCleanup");
const { normalizeSpecDir, readSpecAssociation } = require("../lib/featureSpec");

function option(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

function opencodeDbPath() {
  if (process.env.FLOW_OPENCODE_DB) return process.env.FLOW_OPENCODE_DB;
  const dataHome =
    process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
  return path.join(dataHome, "opencode", "opencode.db");
}

function opencodeSessions(worktree) {
  const db = opencodeDbPath();
  if (!fs.existsSync(db)) return [];
  let DatabaseSync;
  try {
    ({ DatabaseSync } = require("node:sqlite"));
  } catch {
    console.error(
      "OpenCode sessions skipped: this Node.js has no node:sqlite (Node 22.5 or later).",
    );
    return [];
  }
  const handle = new DatabaseSync(db, { readOnly: true });
  try {
    const rows = handle
      .prepare(
        `SELECT id, cost, tokens_input, tokens_output, tokens_cache_read,
                tokens_cache_write, time_created, time_updated
         FROM session_v2
         WHERE directory = ? AND parent_id IS NULL`,
      )
      .all(worktree);
    return rows.map(cost.parseSessionRow);
  } finally {
    handle.close();
  }
}

/** Cost summary of `branch`; `worktree` is the checkout it was built in. */
function measure({ repo, branch, worktree, base = "develop" }) {
  const summary = cost.summarize(opencodeSessions(worktree));
  let commits;
  try {
    commits = Number(git(repo, ["rev-list", "--count", `${base}..${branch}`]));
  } catch {
    commits = 0;
  }
  return { summary, commits };
}

/** Appends the run's row to `<spec>/cost.md` in `repo`; returns the file path. */
function record(repo, row, spec) {
  const file = path.join(repo, spec, "cost.md");
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, cost.costFileHeader(spec));
  }
  const text = fs.readFileSync(file, "utf8");
  fs.writeFileSync(file, `${text.replace(/\s*$/, "")}\n${row}\n`);
  return file;
}

function main() {
  const repo = git(process.cwd(), ["rev-parse", "--show-toplevel"]);
  const branch = option("--branch", git(repo, ["branch", "--show-current"]));
  const worktree = path.resolve(option("--worktree", repo));
  const { summary, commits } = measure({
    repo,
    branch,
    worktree,
    base: option("--base", "develop"),
  });
  if (process.argv.includes("--json")) {
    console.log(
      JSON.stringify({ branch, worktree, commits, ...summary }, null, 2),
    );
    return;
  }
  const row = cost.ledgerRow(summary, {
    date: new Date().toISOString().slice(0, 10),
    branch,
    commits,
  });
  console.log(`${cost.LEDGER_HEADER}\n${row}`);
  if (process.argv.includes("--record")) {
    let spec;
    try {
      spec =
        normalizeSpecDir(repo, option("--spec")) ||
        normalizeSpecDir(repo, readSpecAssociation(worktree));
    } catch (err) {
      console.error(`agent-cost: ${err.message}`);
      process.exit(1);
    }
    if (!spec) {
      console.error(
        "agent-cost: --record needs an associated spec: run from a feature worktree started with feature:start, or pass --spec specs/<NNN>-<name>.",
      );
      process.exit(1);
    }
    console.log(`\nRecorded in ${record(repo, row, spec)}`);
  }
}

if (require.main === module) main();

module.exports = { measure, record };
