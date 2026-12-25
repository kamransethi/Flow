# Self-healing harness — plan

Date: 2026-12-24. Companion analysis with the evidence and the verdict:
[self-healing-harness-analysis.md](self-healing-harness-analysis.md).

## Principles

1. **Human-gated judgment, mechanical enforcement.** Agents and scripts
   surface and propose; the owner decides; checks enforce what was decided.
2. **Smallest addition first.** Every proposed mechanism below is one file or
   one rule; nothing needs a spec unless it graduates into one.
3. **Measure before building more.** The corpus is 34 rows old. The next
   mechanism only earns its place if the digest and health line show the gap
   it closes.
4. **Introspection budget.** Process work inside a product session is capped
   (proposal: ~10% of the session's tool calls) unless the owner widens it.
   Record when the cap binds, do not silently exceed it.

## P0 — already built (no work, listed to prevent rebuilding)

- Feedback rows and digest: `harness/state/feedback/` (ADR 0029, spec 209),
  `harness/bin/session-start.js`, `harness/lib/sessionState.js`.
- Release retrospective block: `scripts/release.mjs`; contract in
  `.agents/skills/flow-release/SKILL.md` § 3.
- Enforcement: `harness/checks/`, shrink-only baselines (ADR 0012),
  acceptance hashes, gate stamps (`harness/config/validation.json`).
- Behavioral evals: `harness/evals/` + `npm run eval:agent`.
- In-flight fixing with review routing for `harness/` changes (`AGENTS.md`
  STOP 7) — proven in session `ses_d5badd0`.

## P1 — close the graduation loop (docs-only, do now)

1. **Deterministic response to graduation candidates.** Add one sentence to
   the lifecycle step in `harness/HARNESS.md` (§ The lifecycle, step 10) and
   `harness/README.md`: when `session:start` prints a repeated check-id as a
   graduation candidate, the session either opens/queues the fix or records
   the deferral in that run's feedback row. This turns the digest from
   information into an obligation — the cheapest possible fix for graduation
   starvation.
2. **Publish the quality bar for rows.** Append one exemplar link (the
   release row `harness/state/feedback/2026-12-24-release-v2026.12.2401.md`)
   to `harness/state/feedback/README.md` as the standard a "good" row meets:
   one concrete friction, one actionable fix. No new template — the format
   stays single-row and parser-stable.
3. **Name the introspection cap** in `harness/docs/WORKFLOW.md § Agent token
   budget` (one line): in-flight process fixes count against the budget;
   blocking frictions are the exception and say so in the feedback row.

## P2 — one new script: harness health line (small, testable)

`node harness/bin/harness-health.js` (or a `--health` flag on session-start):
derive, from existing artifacts only, ≤10 lines:

- feedback rows in the last 7/30 days and the `None.` share;
- top repeated check-ids (the same tally the digest already computes, over
  all rows, not the last three);
- graduation rate: rows deleted (graduated) vs appended, from git history of
  `harness/state/feedback/`;
- total cost from the last N `cost.md` rows.

One Jest test in `harness/tests/`. No new state, no instrumentation, no
network. This is the only new machinery this plan recommends.

## P3 — eval regression on graduation (on-event, not scheduled)

When a graduation changes agent-facing instructions (a skill, `AGENTS.md`,
`harness/docs/`), add or update one task in `harness/evals/tasks/` that fails
if the behavior regresses. Already demonstrated informally by
`harness/tests/factorySkills.test.ts` asserting skill content. Use the eval
suite, not new infrastructure; skip for pure mechanical checks (those have
real tests).

## P4 — scheduled retrospection digest (optional, later)

When the corpus is large enough that owner memory misses candidates (the P2
graduation-rate line shows it), add a weekly automation that posts the
graduation shortlist. Do not build before P2 produces evidence it is needed.

## Explicit do-not-build list

- Autonomous self-modification of harness rules or unattended process
  judgment (no oracle; see analysis § 5.2).
- LLM-written or auto-rewritten guidance (`AGENTS.md`, skills).
- Per-run observer agents (doubles cost; the transcript already serves).
- Dashboards beyond the P2 health line.
- Any change to the feedback-row format (parser- and test-stable by design).

## Retirement criteria — when to stop

The harness is maturing, not growing. Stop adding mechanisms when, per the
P2 health line over a trailing month:

- no check-id repeats across rows (graduation candidates stay empty);
- the `None.` share stays high without complaints reaching the owner;
- cost per run is flat or falling.

Then freeze new checks and maintain baselines only. Revisit only when a new
failure class appears twice.

## Open questions for the owner

1. In-flight process fixes: acceptable to interrupt a product task, or defer
   to the next session unless blocking? (This plan assumes: blocking-only
   in-flight, everything else recorded.)
2. The introspection cap number (~10%): right size?
3. Graduation authority: owner-only, or owner + agent-initiated fix specs?

## What this plan deliberately skips

No commit, gate or feature lifecycle for the analysis docs themselves
(docs-only, outside guidance scan). No new feedback categories, no metrics
instrumentation, no automation until P2 justifies it.
