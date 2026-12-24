# Feature Specification: harness-feedback-digest

**Spec**: `197-harness-feedback-digest`
**Mockup**: `(manual)`
**Created**: 2026-12-22
**Status**: Implemented (2026-12-21)
**Workflow**: spec-kit

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

<!-- Fill before implementation: record the goal, scope, assumptions/exclusions and the owner's confirmed paraphrase. -->
- **Goal**: keep the harness aware of its own recorded friction by default, and make every friction fix traceable to the row it kills, so the harness evolves instead of only accumulating ledger rows.
- **Scope**: (A) `npm run session:start` prints a harness-feedback digest — the last 3 rows of `harness/state/HARNESS-FEEDBACK.md` plus every check-id appearing in ≥2 rows flagged as a graduation candidate; (B) a written closure convention: a fix's `## Understanding` names the friction text it kills. <!-- lint-docs-ignore -->
- **Assumptions / exclusions**: repeat detection matches exact colon-form ids (`lint:docs`, `acceptance:verify`) only, never prose similarity; excluded: fixing the two known lint ergonomics, the PowerShell/UTF-8 discipline line, any `finish-feature.js` change, any new ADR.
- **Confirmed paraphrase**: owner picked "A + B: digest + closure" from card options (2026-12-21) and approved the technical plan unchanged.

## Approaches considered

<!-- Record alternatives and the chosen approach; for a trivial change, note why no alternative was needed. -->
- **Option 1**: print the digest from the raw ledger in `session:start` — mechanical, no new record home, awareness lands at the one moment every session already reads.
- **Option 2**: keep relying on manual graduation into `STATE.md` Next (status quo) — already lossy: the current ledger holds ungraduated repeats (`lint:docs` in rows 8 and 10, `acceptance:verify` reruns in rows 10 and 11).
- **Option 3**: a gate level judging friction prose — rejected by ADR 0029 (`docs/adr/0029-one-home-per-record.md`): a lint cannot judge prose; counting exact ids is mechanical, not judgment.
- **Chosen**: Option 1 plus the Option-1 closure convention line in the finish docs.

## Problem

`node harness/bin/session-start.js` prints `STATE.md` and branch notes only. The append-only ledger `harness/state/HARNESS-FEEDBACK.md` (ADR 0029) is therefore invisible to a fresh session unless an agent voluntarily re-reads it, so the "repeated friction graduates into `STATE.md` Next" rule is wishful. Nothing links a landed fix back to the friction it killed, so open and resolved frictions stay indistinguishable and the same candidate can be re-proposed forever. <!-- lint-docs-ignore -->

## User scenarios

- As the next session's agent, I run `npm run session:start` and immediately see recent friction rows and which check-ids repeat, so I avoid known friction and graduate repeats into `STATE.md` Next or a fix spec.
- As the owner, I read a fix spec's `## Understanding` and see which ledger row it kills, so `rg` closes the feedback loop without editing history.

## Requirements

- **FR-001**: `npm run session:start` prints a `## Harness feedback` section after `STATE.md`: the last 3 data rows of `harness/state/HARNESS-FEEDBACK.md` verbatim, or a missing-file note when the ledger is absent. <!-- lint-docs-ignore -->
- **FR-002**: the section lists every colon-form check-id that appears in 2 or more rows, with its row count, as graduation candidates; ids appearing in one row are not listed.
- **FR-003**: `harness/HARNESS.md` and `harness/docs/WORKFLOW.md` state the closure convention: when a fix lands, its spec's `## Understanding` names the friction text it kills.

## Clarifications

- None.

## Acceptance criteria

- **AC-001** (FR-001): `harness/tests/sessionStart.test.ts` proves `buildSessionContext` renders the last 3 ledger rows and a missing-file note when the ledger is null.
- **AC-002** (FR-002): the same test file proves a repeated check-id is listed with its row count and a single-row id is not listed.
- **AC-003** (FR-003): `harness/tests/factorySkills.test.ts` asserts `harness/HARNESS.md` carries the closure-convention sentence; `lint:docs` keeps every path named in the touched docs resolving.

## Out of scope

- Fixing `lint:message-contracts` `!==` comparisons or `lint:untracked-imports` new-file ergonomics (they graduate separately now that the digest surfaces them).
- A PowerShell/UTF-8 file-editing discipline line.
- Changing `finish-feature.js`, the ledger's append-only format, or `STATE.md`'s curated-handoff role.
- Any ADR: ADR 0029's homes and rules are unchanged.

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?` — pure logic, Layer 1 Jest.
- Proof: `npm run test:harness` covers AC-001/AC-002 (`harness/tests/sessionStart.test.ts`) and AC-003 (`harness/tests/factorySkills.test.ts`).
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `harness/lib/sessionState.js` | `buildFeedbackDigest` parser and the new context section |
| `harness/bin/session-start.js` | Reads the ledger, passes it to `buildSessionContext` |
| `harness/tests/sessionStart.test.ts` | AC-001/AC-002 digest tests |
| `harness/tests/factorySkills.test.ts` | AC-003 closure-convention assertion |
| `harness/HARNESS.md` | Closure convention at the finish step |
| `harness/docs/WORKFLOW.md` | Same convention at the finish mechanics |
| `harness/README.md` | Session-start row mentions the digest |
| `harness/state/HARNESS-FEEDBACK.md` | Header prose gains the closure sentence | <!-- lint-docs-ignore -->
