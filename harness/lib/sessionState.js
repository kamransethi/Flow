"use strict";
/**
 * harness/lib/sessionState.js — the text an agent reads at session start
 * (ADR 0019): harness/state/STATE.md, recent handoff fragments, the branch's
 * notes, the feedback digest and finished worktrees.
 */

/** File name of a branch's notes under harness/state/branches/. */
function branchSlug(branch) {
  return branch.replace(/[^A-Za-z0-9._-]+/g, "-");
}

/**
 * Orders fragment file names: base names first, then their `-2`, `-3`, ...
 * collision suffixes numerically (plain lexicographic sort puts `-10` before
 * `-2` and `foo-2.md` before `foo.md`).
 */
function compareFragmentNames(a, b) {
  const parse = (name) => {
    const m = /^(.*?)(?:-(\d+))?\.md$/.exec(name);
    return m
      ? { base: m[1], n: m[2] ? Number(m[2]) : 1 }
      : { base: name, n: 1 };
  };
  const pa = parse(a);
  const pb = parse(b);
  if (pa.base !== pb.base) return pa.base < pb.base ? -1 : 1;
  return pa.n - pb.n;
}

const STATE_LINE_BUDGET = 40;
const STATE_LINE_WARN = 36;

/** Physical lines, counted the way harness/tests/lintRatchetsDocs.test.ts counts them. */
function stateLineCount(state) {
  return state.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n").length;
}

const rowText = (entry) => (typeof entry === "string" ? entry : entry.row);

/**
 * Digest of the feedback fragments under harness/state/feedback/ for session
 * start (ADR 0029, spec 209): one file per finished run, ordered by file name.
 * Shows the last three rows verbatim, plus every known script id repeated in
 * two or more rows as a graduation candidate. `scriptNames` filters ids to
 * real npm scripts, so prose tokens like `localhost:4321` never qualify.
 * Returns null when there are no rows yet.
 */
function buildFeedbackDigest(rows, scriptNames) {
  const known = new Set(scriptNames);
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const tally = new Map();
  for (const entry of rows) {
    const row = rowText(entry);
    // One count per row: a row naming lint:docs twice still repeats once.
    const ids = new Set(
      [...row.matchAll(/\b[a-z][a-z0-9]*(?::[a-z0-9-]+)+\b/g)].map(
        (match) => match[0],
      ),
    );
    for (const id of ids) {
      if (known.has(id)) tally.set(id, (tally.get(id) ?? 0) + 1);
    }
  }
  const lines = rows.slice(-3).map(rowText);
  const candidates = [...tally.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (candidates.length > 0) {
    lines.push(
      "",
      "Graduation candidates (repeated check-ids; graduate into STATE.md Next or a fix spec):",
      ...candidates.map(([id, count]) => `- ${id} — ${count} rows`),
    );
  }
  return lines;
}

/**
 * Three-machine sync warning (spec 243): read-only ahead/behind/dirty state
 * vs origin/develop. Returns null when current and clean, or when unknown
 * (offline fetch failed) — session start never blocks on sync state.
 */
function buildSyncLines(sync) {
  if (!sync) return null;
  const { ahead = 0, behind = 0, dirty = 0 } = sync;
  if (ahead === 0 && behind === 0 && dirty === 0) return null;
  const parts = [];
  if (behind > 0) parts.push(`${behind} behind origin/develop`);
  if (ahead > 0) parts.push(`${ahead} ahead of origin/develop`);
  if (dirty > 0) parts.push(`${dirty} dirty file(s)`);
  return [
    "",
    `SYNC WARNING: ${parts.join(", ")}. Start clean or stop: pull --ff-only when clean on develop, push or report ahead commits, and never code on stale develop (AGENTS.md § Three-machine sync).`,
  ];
}

function buildSessionContext({
  branch,
  worktree,
  sync,
  state,
  branchNotes,
  handoffs = [],
  plan,
  removed = [],
  feedback,
  scriptNames = [],
  reviewerModelStatus = null,
}) {
  const notesPath = `harness/state/branches/${branchSlug(branch)}.md`;
  const finished = plan.filter((wt) => wt.action === "remove");
  const others = plan.filter((wt) => !wt.isMain && wt.action !== "remove");
  const stateLines = state ? stateLineCount(state) : 0;
  const lines = [
    "# Flow session state (harness/bin/session-start.js)",
    "",
    `Branch: ${branch}  Worktree: ${worktree}`,
    ...(buildSyncLines(sync) ?? []),
    ...(reviewerModelStatus ? [reviewerModelStatus] : []),
    "Read this, then start from Next. Add a handoff fragment under harness/state/handoffs/ before ending the session; curate harness/state/STATE.md on develop only.",
    "",
    "## harness/state/STATE.md",
    "",
    state ? state.trim() : "harness/state/STATE.md is missing.",
    ...(stateLines >= STATE_LINE_WARN
      ? [
          `STATE.md is ${stateLines}/${STATE_LINE_BUDGET} lines; trim an entry before adding more (a harness test fails past ${STATE_LINE_BUDGET}).`,
        ]
      : []),
  ];
  if (Array.isArray(handoffs) && handoffs.length > 0) {
    const recent = handoffs.slice(-3);
    lines.push(
      "",
      "## Recent handoffs (harness/state/handoffs/)",
      "",
      ...recent.map((h) => `- ${h.name}: ${h.summary}`),
    );
    if (handoffs.length > recent.length) {
      lines.push(
        `${handoffs.length - recent.length} older handoff fragments under harness/state/handoffs/.`,
      );
    }
  }
  lines.push(
    "",
    `## Branch notes: ${notesPath}`,
    "",
    branchNotes
      ? branchNotes.trim()
      : "No notes yet. Write branch notes here before ending the session.",
  );
  if (feedback !== undefined) {
    const digest =
      Array.isArray(feedback) && feedback.length > 0
        ? buildFeedbackDigest(feedback, scriptNames)
        : null;
    lines.push("", "## Harness feedback (harness/state/feedback/)", "");
    if (feedback === null) {
      lines.push("harness/state/feedback/ is missing.");
    } else if (digest) {
      lines.push(
        "One file per finished run under harness/state/feedback/ (ADR 0029). Recent rows:",
        "",
        ...digest,
      );
    } else {
      lines.push("harness/state/feedback/ has no rows yet.");
    }
  }
  if (removed.length > 0) {
    lines.push(
      "",
      "## Removed finished worktrees",
      "",
      ...removed.map((wt) => `- ${wt.branch} (${wt.path})`),
    );
  }
  if (finished.length > 0) {
    lines.push(
      "",
      "## Finished worktrees",
      "",
      ...finished.map((wt) => `- ${wt.branch} (${wt.path})`),
      "",
      "Merged and clean. Remove them with `node harness/bin/clean-worktrees.js --apply`.",
    );
  }
  if (others.length > 0) {
    lines.push(
      "",
      "## Other worktrees",
      "",
      ...others.map((wt) => `- ${wt.branch || "(detached)"}: ${wt.reason}`),
    );
  }
  return `${lines.join("\n")}\n`;
}

module.exports = { branchSlug, buildSessionContext, buildSyncLines, compareFragmentNames };
