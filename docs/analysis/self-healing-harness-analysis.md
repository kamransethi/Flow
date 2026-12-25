# Self-healing and self-aware harness — analysis

Date: 2026-12-24.
Evidence: session `ses_d5badd0afffdH3Kt7YEFzd9w3D` (skimmed from the OpenCode
store), the `harness/state/feedback/` corpus, and the harness code cited
inline. Companion plan: [self-healing-harness-plan.md](self-healing-harness-plan.md).

## 1. The question and the terms

The owner asks: this platform is young and maturing in flight. What are the
realistic ways for the harness to become self-aware and self-healing? Two are
named already — the agent fixing processes, skills and scripts while it codes,
and an end-of-job retrospective whose learnings are stored in the harness
folders and actioned over time.

Working definitions for this analysis:

- **Self-aware** — the system knows what happened in past runs and brings it
  to the next run unprompted (memory + surfacing).
- **Self-healing** — failures in the process get detected and fixed with
  little or no human arbitration (detect → diagnose → fix → verify, closed).

## 2. What the example session proves

Session facts: 481 messages, ~1,162 tool calls, ~4.16M input tokens, ~$0.74
model cost, two compactions, 2026-12-23 → 24. The task ("hide beta features
behind flags, fix defaults, release today") turned partly into a
platform-maturation task. The frictions, and where each learning landed:

| Friction | Surfaced when | Fix applied | Where the learning now lives |
| --- | --- | --- | --- |
| Publisher identity wrong (`flux-software` vs `kamransethi`) | owner correction mid-run | repo-wide rename across package, docs, tests, skill | preflight checks, docs |
| Listing blockers: extension name taken, display-name collision, icon limits, README media pointing at a dead branch | publish attempts | new preflight module with tests; skill gained a preflight section | `scripts/lib/releaseChecks.js`, skill § 0 |
| Stale bundle budget (`diagram-viewer.css` 3,257 B vs 3,072 B budget) | after the full release gate | budget refreshed; skill now runs `npm run build:release` before the gate so the same failure costs minutes, not hours | `scripts/lib/bundleBudgets.js`, skill § 1 |
| Flaky feature-tour E2E (`Ctrl+W` close hang, unbounded frame probes) | release gate | test hardened, proven with `--repeat-each` | `src/__tests__/e2e/40-feature-tour.spec.ts` |
| A concurrent session mutated `develop` mid-release | mid-run | owner question, reconciliation | process only — nothing enforces it |
| Registry moderation latency, CDN caching of listing images | after publish | verify steps and a "do not republish" rule | skill failure handling |

The owner then asked the loop-closing question ("review the history of this
chat … just like the harness does"), and the learnings were written into the
`Release retrospective` block in `scripts/release.mjs`, the retrospective
contract in `.agents/skills/flow-release/SKILL.md` § 3, a feedback row
(`harness/state/feedback/2026-12-24-release-v2026.12.2401.md`), and the state
handoff.

Three observations this session earns:

1. **In-flight fixing worked.** Four of six frictions became permanent
   artifacts in the same session, with tests, and survived `flow-review`.
2. **Improvement moves failures left; it does not remove them.** The improved
   pipeline still failed twice after the gate (stale budget, flaky E2E). The
   wins are earlier and cheaper failures, not zero failures.
3. **The most reliable sensor is still the owner.** Both retrospectives in
   this session began with an explicit owner prompt. The agent fixed readily
   when told; it did not consistently initiate reflection on its own.

## 3. The loop that already exists

The harness already implements a full learning loop. Each link, with its
honest weakness:

| Link | Where | Weakness |
| --- | --- | --- |
| Record | `harness/state/feedback/` one row per finished run (ADR 0029, spec 209) | quality depends on a context-tired model; drift toward boilerplate rows |
| Surface | `npm run session:start` digest: last three rows + check-ids repeated across rows as graduation candidates (`harness/lib/sessionState.js`) | tiny by design; history beyond it is searchable, not surfaced |
| Graduate | repeated friction → `STATE.md` Next or a fix spec (spec 209 exists because of rows; spec 214 fixed a recorded worktree-geometry row) | fully manual; the graduation rate is the whole game |
| Enforce | checks, baselines (ADR 0012), preflights, skill text, docs rules | each new check is future friction; risk of inflation |
| Close | graduated rows are deleted from `harness/state/feedback/` | nothing verifies the fix actually killed the friction class |

Corpus health today: 34 rows, 4 of them `None.` — the record link is healthy;
the graduation link is the bottleneck because it depends on the owner
noticing.

## 4. The ways — survey with verdicts

### A. In-flight self-repair (fix while coding)

Fix the skill, script or check the moment it bites, inside the same session.

- Evidence: this is the session's dominant pattern; it produced
  `releaseChecks.js`, the budget refresh, the E2E hardening, the skill rewrite.
- Strengths: highest-fidelity context; repro is live; payoff immediate; no
  knowledge loss between detection and fix.
- Failure modes: scope creep (a release task becoming a harness rewrite —
  measurable in this session's tool-call count); self-modification under
  pressure, where the rule that just bit you gets loosened instead of
  understood; harness edits racing concurrent sessions.
- Verdict: **viable and already working, but it must be bounded** — allow it
  for blocking frictions, require a feedback row, and route `harness/` edits
  through `flow-review` as the harness already mandates.

### B. End-of-job retrospective (record, digest, act later)

One feedback row per run, a release retrospective block, handoffs, and the
session-start digest.

- Evidence: 34-row corpus; the release retrospective now codified in the
  release script and skill.
- Strengths: cheap; append-only unique files never conflict; the digest gives
  every session cold-start awareness; graduation-by-deletion keeps it clean.
- Failure modes: hindsight bias (records noticed friction, not unnoticed
  waste — the session's 4.2M input tokens were its largest cost and no row
  mentions them); nothing enforces the "proposed fix" column; rows are prose,
  so quality varies.
- Verdict: **viable, cheap, and it is memory — not healing.** Its value is
  realized only when graduation happens.

### C. Mechanical graduation (the real lever)

Repeated friction becomes a check, baseline, preflight or generator so the
failure class becomes impossible or loud instead of "a lesson the next agent
must read". This repo's strongest suit: `lint:docs` resolving every cited
path, shrink-only baselines, acceptance hashes, release preflights.

- Failure mode: guardrail inflation. Spec 209 documents how much friction the
  harness itself caused (whole sessions lost to hooks, merges, baselines) —
  each check is a future false positive waiting to happen.
- Verdict: **the highest-value mechanism, and it needs an editor**: graduate
  only repeated, high-cost, mechanically-checkable frictions.

### D. Behavioral regression (agent evals)

`harness/evals/` has 14 outcome-graded tasks with rubric judges and run
transcripts. When a graduation changes agent-facing behavior, an eval task is
the regression test for it.

- Failure mode: eval runs are stochastic and cost real tokens; the README
  itself says judge scores are uncalibrated signals.
- Verdict: **viable, use sparingly** — for harness promises that changed, not
  for every fix.

### E. Derived metrics (quantitative self-awareness)

Cost rows per spec already exist. Nothing aggregates them: no friction counts
by area, no gate-failure rates, no "None." ratio, no token trends.

- Failure mode: metrics theater — collection nobody acts on.
- Verdict: **viable as one small digest derived from existing artifacts**;
  do not add live instrumentation for it.

### F. Scheduled retrospection

A scheduled automation reads rows, cost rows and gate stamps and hands the
owner a shortlist of graduation candidates weekly.

- Verdict: **viable and cheap later**; pointless until the corpus volume
  makes the owner-must-remember path fail. P4 in the plan.

### G. Observer agents (worker + watcher)

A second agent watches the first and records friction live.

- Verdict: **not recommended.** It doubles token cost for marginal gain; the
  transcript is already the observer, as this analysis demonstrates by mining
  the store after the fact.

### H. What must not be built

- **Autonomous self-modification of harness rules** — "the process is wrong"
  is intent-laden; the actor and the reviewer share a model class; there is no
  ground truth for process quality; and the harness is the measurement
  instrument, so it cannot validate its own edits.
- **LLM-written guidance** (auto-rewriting `AGENTS.md` or skills) — guidance
  rot, contradictions with mechanical checks, and the guidance is the one
  artifact every future session inherits.
- **A per-run observer agent** (see G).
- **New dashboards** beyond one digest (see E).
- **A wider feedback-row format** — the current single-row format is parsed by
  `harness/lib/sessionState.js` and asserted by tests; a richer format was
  already tried and reverted for merge conflicts (spec 209).

## 5. Viability — coming clean

1. **Self-awareness: yes, bounded.** The harness can remember, surface,
   enforce and measure. It cannot perceive what was never recorded. The
   largest cost in the example session — re-reading files across 4.2M input
   tokens — is invisible to the whole loop because nothing measures it.
   Self-awareness is honest only when paired with measurement (way E).
2. **Self-healing: no, in the strong sense.** Unattended detect → fix →
   verify for *process* is not achievable, because process correctness is a
   judgment about owner intent, and there is no oracle outside the harness to
   validate the harness. For *mechanically detectable* breakage (stale
   budgets, missing preflight, flaky tests, dead doc pointers) the weak sense
   is real and already working — those were exactly the failures fixed and
   enforced in the example session.
3. **The working loop is human-gated.** Friction → row → repeat flag → owner
   decision → fix spec → enforced check → graduation. Every link exists. The
   weak links are row quality (tired model, boilerplate drift), graduation
   rate (depends on owner memory), and verification that a fix killed its
   friction class.
4. **Diminishing returns are near.** The session's tail frictions (moderation
   queues, CDN caches, concurrent sessions) cannot be prevented by any check,
   only detected earlier. Every new check taxes every future session. The
   platform is young enough that the loop still pays for itself — guardrails
   repeatedly catch real mistakes — but the maturity endgame is fewer new
   checks, not more.
5. **Introspection has a cost ceiling.** The example session spent a
   substantial share of its calls fixing the pipeline instead of shipping the
   product — correct once, ruinous as a habit. Any self-healing ambition needs
   an explicit budget for process work inside product sessions.

**Verdict.** A *learning* harness with a human-gated improvement loop is
viable, half-built, and demonstrably paying for itself. A *self-healing*
harness in the strong, autonomous sense is not viable and pretending
otherwise would produce process theater and guardrail debt. The honest target
is: small memory, loud repeats, mechanical graduation, measured cost — and
the discipline to stop.

## 6. Failure modes to design against

- **Boilerplate rows** — retrospective written to satisfy the rule, not to
  remember. Countered by keeping the format tiny and by exemplars, not by
  more template.
- **Graduation starvation** — rows accumulate, nothing ships. Countered by
  the repeat-flag digest and a deterministic response rule (plan P1).
- **Guardrail inflation** — checks outlive their friction. Countered by the
  graduation bar (repeated + costly + checkable) and retirement criteria
  (plan § 5).
- **Self-referential validation** — the harness judging its own fixes.
  Countered by keeping judgment with the owner and evidence with evals.
- **Concurrent-session races** — two sessions learning and editing the same
  guidance. Countered by the existing one-file-per-record rule and by routing
  harness edits through review.
