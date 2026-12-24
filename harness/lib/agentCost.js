"use strict";
/**
 * harness/lib/agentCost.js — cost of one feature run from OpenCode's local
 * records (ADR 0019). Pure parsing and arithmetic; harness/bin/agent-cost.js
 * does the database read.
 *
 * OpenCode stores one `session_v2` row per session with its model, recorded
 * cost and token totals. Feature sessions run with `directory` set to the
 * worktree path, so the worktree identifies them.
 */

const EMPTY = () => ({
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
});

function addUsage(into, usage) {
  for (const key of Object.keys(into)) into[key] += usage[key] || 0;
  return into;
}

function parseSessionRow(row) {
  return {
    sessionId: row.id,
    usd: Number(row.cost) || 0,
    usage: {
      input: Number(row.tokens_input) || 0,
      output: Number(row.tokens_output) || 0,
      cacheRead: Number(row.tokens_cache_read) || 0,
      cacheWrite: Number(row.tokens_cache_write) || 0,
    },
    timestamps: [Number(row.time_created), Number(row.time_updated)].filter(
      (t) => Number.isFinite(t) && t > 0,
    ),
  };
}

/** Minutes of activity: the sum of gaps between events that are at most `gapMinutes` long. */
function activeMinutes(timestamps, gapMinutes = 5) {
  const sorted = timestamps.filter(Number.isFinite).sort((a, b) => a - b);
  let ms = 0;
  for (let i = 1; i < sorted.length; i++) {
    const gap = sorted[i] - sorted[i - 1];
    if (gap <= gapMinutes * 60_000) ms += gap;
  }
  return Math.round(ms / 60_000);
}

function summarize(sessions) {
  const tokens = EMPTY();
  const timestamps = [];
  let usd = 0;
  for (const s of sessions) {
    usd += s.usd;
    addUsage(tokens, s.usage);
    timestamps.push(...s.timestamps);
  }
  return {
    sessions: sessions.length,
    usd,
    tokens,
    activeMinutes: activeMinutes(timestamps),
  };
}

const LEDGER_HEADER = [
  "| Date | Branch | Commits | OpenCode sessions | OpenCode USD | Active min | Tokens in / out / cache read / cache write |",
  "|---|---|---:|---:|---:|---:|---|",
].join("\n");

function kilo(n) {
  return n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : `${(n / 1e3).toFixed(1)}k`;
}

function ledgerRow(s, { date, branch, commits }) {
  const t = s.tokens;
  return [
    "",
    date,
    `\`${branch}\``,
    commits,
    s.sessions,
    `$${s.usd.toFixed(2)}`,
    s.activeMinutes,
    `${kilo(t.input)} / ${kilo(t.output)} / ${kilo(t.cacheRead)} / ${kilo(t.cacheWrite)}`,
    "",
  ]
    .join(" | ")
    .trim();
}

/** Header of a spec's cost.md, shared by feature:finish and agent-cost --record. */
function costFileHeader(spec) {
  return [
    `# Cost per run — ${spec}`,
    "",
    "One row per finished run of this spec, appended after the merge by harness/lib/finishFeature.js.",
    "",
    LEDGER_HEADER,
    "",
  ].join("\n");
}

module.exports = {
  parseSessionRow,
  activeMinutes,
  summarize,
  ledgerRow,
  LEDGER_HEADER,
  costFileHeader,
};
