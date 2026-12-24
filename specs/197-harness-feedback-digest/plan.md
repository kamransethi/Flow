# Implementation Plan: harness-feedback-digest

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-22

## Approach

- Add a pure `buildFeedbackDigest(feedback, recent)` to `harness/lib/sessionState.js`: parse data rows after the `| Date | Spec | Friction | Proposed fix |` header, take the last 3 verbatim, tally colon-form check-ids per row (a row counts an id once) and list ids with a tally ≥2 as graduation candidates.
- `buildSessionContext` takes an optional `feedback` string and appends a `## Harness feedback` section after `STATE.md`; `harness/bin/session-start.js` only adds one `readOrNull` for `harness/state/HARNESS-FEEDBACK.md`. <!-- lint-docs-ignore -->
- Docs move together (whole-change rule): closure convention in `harness/HARNESS.md` and `harness/docs/WORKFLOW.md`, digest mention in `harness/README.md`, one sentence in the ledger header.
- Reuses the existing lib-pure + bin-thin + `harness/tests` pattern (ADR 0019); no new homes, no ADR (ADR 0029 untouched).

## Architecture and contracts

- Harness-only change; no `src/` code, no message types, no persistence format change.
- The ledger stays append-only; rows are printed, never rewritten. `STATE.md` stays the curated handoff — the digest points at the ledger.

## Files and layers

- `harness/lib/sessionState.js` — new pure function + context section. Layer 1: `harness/tests/sessionStart.test.ts`.
- `harness/bin/session-start.js` — one `readOrNull` and one argument.
- `harness/tests/sessionStart.test.ts` — AC-001/AC-002.
- `harness/tests/factorySkills.test.ts` — AC-003 (asserts the convention sentence).
- `harness/HARNESS.md`, `harness/docs/WORKFLOW.md`, `harness/README.md`, `harness/state/HARNESS-FEEDBACK.md` — docs prose. <!-- lint-docs-ignore -->

## Risks and out of scope

- Repeat detection matches exact colon-form ids only; prose-only frictions will not flag (accepted).
- `session:start` output grows about 6 lines.
- Out of scope: the two lint ergonomics fixes, the UTF-8 discipline line, `finish-feature.js`, any ADR.
