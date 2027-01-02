---
name: flow-build
description: Default build flow when the user asks to build, change or fix something — ask clarifying questions, paraphrase the understanding, resolve architecture concerns, show a short technical plan for approval, then implement, review and gate.
---

# flow-build

Use this for every request to build, change or fix something. Skip it for
unattended wave runs (`.opencode/agents/flow-wave.md`), which already have an
approved plan. For a non-trivial or ambiguous feature, run the `flow-assess`
skill (`.agents/skills/flow-assess/SKILL.md`) before writing a spec; a `kill`
or `needs-clarification` verdict stops before implementation.

## 1. Questions — before any plan or code

**Fact-check first.** Verify every factual claim and premise in the owner's request against the actual code with `codegraph explore`, `rg` or source reads before planning; if the code differs, say what is actually true before proposing or building. Ask the user every question whose answer changes what gets built: scope, behaviour, edge cases, UX, compatibility, acceptance. Ask only what the repo cannot answer; read the code first instead of asking. Whenever you make an assumption that changes what gets built, paraphrase the request and ask it through the structured question tool (card options with descriptions, recommended option first), never as prose. Bundle the questions in one round with the question tool. If the request is already unambiguous, say so and continue. If the user says "just do it", state your assumptions and continue.

## 2. Architecture — before the plan

Settle how it fits before proposing technology:

- Trace impact with `codegraph explore` (fall back to `rg` if not installed).
- Check what exists: `harness/docs/ABSTRACTIONS.md § Before you build X, use Y`;
  the matching task in `harness/docs/RECIPES.md`; shared UI components and
  tokens in `harness/docs/DESIGN.md` for UI work.
- Respect the runtime boundaries and contracts in `AGENTS.md` and
  `harness/docs/ARCHITECTURE.md`; message types and payloads live in
  `src/shared/messageTypes.ts`; generated files change only through their
  generator.
- Check the invariants and settled decisions in `AGENTS.md`; reuse existing
  helpers and services instead of adding parallel ones.
- Pick the test layer from `harness/docs/TESTING.md § Which layer verifies your change?`.

Resolve architecture choices yourself. Raise only trade-offs that change the
user's requirements, scope, cost or risk.

## 3. Paraphrase — before the plan

In a few lines, state the owner's goal and requested behaviour, the scope,
corrections from the code fact-check, your assumptions and the explicit
exclusions, plus the owner's confirmed paraphrase of what will be built. This
is not a second questionnaire: ask only the questions whose answers change the
result, and when you must assume something that changes what gets built, ask
via the structured question tool (card options with descriptions, recommended
option first), never as prose. For a feature, copy the final understanding into
`## Understanding` in the owning spec and record rejected and chosen
alternatives under `## Approaches considered` before implementation. If the
user says "just do it", state assumptions and continue.

## 4. Precedence

- **Defects and unexpected behaviour:** use `flow-debug` for reproduction and
  root-cause isolation before implementing a fix.
- **UI work:** `npm run mockup:new -- <name> --html <path>` and the
  acceptance flow in `harness/docs/ACCEPTANCE.md` stay mandatory before
  production UI work.
- **Mandatory review paths:** when the change touches `src/shared/`,
  `harness/`, `.opencode/agents/` or security/trust boundaries, use
  `flow-review` after focused implementation checks and before the gate and
  finish. Run `npm run check:review-model`, dispatch the `flow-reviewer` agent
  (it writes `review.md` with the required metadata block), and remember the
  gate runs `lint:review`. Review never replaces the gate; a failing gate is
  never fixed by review prose.
- **Advisory spec review:** for every spec-kit spec, after filling `spec.md`,
  `plan.md`, `tasks.md` and `checklist.md` and before implementation, dispatch
  the `flow-spec-reviewer` agent; it writes `spec-review.md` in the owning
  spec folder. This step is required, but its verdict is advisory and does not
  block the gate; a missing `spec-review.md` shows as a non-failing
  `lint:specs` advisory notice.

## 5. Plan — show it, get approval

Present a short technical plan (about 20 lines or less):

- Goal and acceptance criteria.
- Approach and architecture decisions: what existing pieces are reused, which
  layers and contracts are touched, any new data or state.
- Files or areas to change.
- Test layer and the check that proves it.
- Risks, trade-offs and explicit out-of-scope.

Wait for the user's approval before editing any file. Answer follow-ups and
update the plan if the decision changes.

## 6. Build — efficiently

- Implement the approved plan directly: don't re-ask decided questions or
  reopen settled architecture. Work in the feature worktree from
  `npm run feature:start -- <name>` and make that directory the agent session
  Location (start the session there or move it; a shell `cd` alone does not
  move it) so worktree-relative reviewer permissions and `feature:finish` cost
  accounting use the worktree.
- Specs and intermediate artifacts live in the tracked `specs/<NNN>-<name>/`
  folder, never in `tmp/` scratch (throwaway prototypes under `tmp/assess/` are
  the only exception). For a feature/behaviour change, run
  `npm run spec:new -- <name>` and fill `spec.md` (Understanding, approaches,
  numbered `FR-###`/`AC-###`), `plan.md`, `tasks.md` and `checklist.md`
  before editing code; docs/comment/typo-only changes and
  behaviour-preserving refactors skip this. Put research notes, evaluation
  reports, mockups and sample artifacts in the owning spec folder.
- Before promising or building a mockup HTML, run
  `npm run mockup:new -- <name> --html <path>` (it copies the HTML into the
  spec folder) to create the spec, frame manifest and itemised checklist in
  the spec's `acceptance/` folder first. Fill every `### <frame>` required item with
  concrete production elements before editing UI. Mark a row complete only
  after its check passes, all required items are checked, its spec is
  non-Draft and `npm run acceptance:verify -- <file>` records screenshot +
  surface hashes; see `harness/docs/ACCEPTANCE.md`.
- Follow the recipe; write the test at the right layer first; make the
  smallest complete change, matching surrounding patterns. No unrequested
  options, refactors or abstractions.
- If implementation reveals something that changes the plan, stop and say
  what changed and why before continuing.
- Prove it: run focused checks, run `npm run check:review-model`, commit the
  code under review, dispatch `flow-reviewer` if the change matches the
  `flow-review` triggers (it writes `review.md` with `Base`, `Head`,
  `Reviewer`, `Model` and `Verdict`), then commit the review artifact and run
  `npm run gate` (which runs `lint:review`), plus the matched Playwright,
  visual or e2e test from `AGENTS.md § Gate` and verified acceptance evidence
  where applicable. Update `tasks.md` checkboxes as checks pass and set
  `spec.md` status (`In progress` → `In validation` → `Implemented (YYYY-MM-DD)`
  only when all tasks are checked and checks are green).
- A phased spec with unchecked later-phase tasks is enqueued in `harness/config/waves.json` and started with `npm run wave:next` (or continued in-session); never end with "next phase, fresh session" while unchecked work remains and nothing is blocked.
- Write one session handoff fragment at `harness/state/handoffs/<date>-<slug>.md`
  on the branch (what changed, decisions, next; first non-heading line is the
  digest summary) and one feedback fragment at
  `harness/state/feedback/<date>-<slug>.md` holding one table row (date,
  owning spec, one-line friction or `none`, optional proposed fix) before the
  final commit and gate: `feature:finish` refuses a dirty worktree, and a
  commit after the gate invalidates its stamp. Then run
  `npm run feature:finish`.
- Report briefly: what changed, where, tests run and their result, anything
  skipped or still risky. No completion claim without a green `npm run gate`
  result stamped on the exact committed HEAD, plus matched acceptance evidence
  where applicable.
