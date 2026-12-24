---
id: "0034"
title: "Per-run state fragments for feedback and handoffs"
status: active
date: 2026-12-22
amends: ["0019", "0029"]
---

# ADR 0034 — Per-run state fragments for feedback and handoffs

## Rule

- **Feedback is one file per finished run.** `harness/state/feedback/<YYYY-MM-DD>-<slug>.md` holds one table row (`| Date | Spec | Friction | Proposed fix |`); the convention lives in `harness/state/feedback/README.md`. Never edit an earlier file; graduation deletes the fragment (git history retains it). `npm run session:start` reads the folder in numeric-aware file-name order and prints the last three rows plus every check-id repeated across rows as a graduation candidate.
- **Session handoffs are one file per session.** `harness/state/handoffs/<YYYY-MM-DD>-<branch-slug>.md` is written on the branch before finishing (never on `develop`, never edited after merge); `session:start` prints the three most recent as file name plus first non-heading line. `harness/state/STATE.md` stays the curated live `## Now` / `## Next` view under 40 lines, edited on `develop` only.
- **No shared append file or dated handoff log.** `harness/state/HARNESS-FEEDBACK.md` is retired (its rows migrated verbatim; git history retains it). <!-- lint-docs-ignore --> Per-feature data such as cost rows stays in the owning spec (`cost.md`, ADR 0029).

## Enforcement

`harness/tests/sessionStart.test.ts` digests both folders, asserts recent order and numeric collision ordering; `harness/tests/harnessHygiene.test.ts` asserts one table row per feedback fragment, unique rows and non-empty handoff fragments; `harness/tests/factorySkills.test.ts` asserts the build and wave instructions name the fragment homes; `npm run lint:docs` resolves the README and doc paths.

## Why

Every finishing branch appended at the same last line of one tracked table, so two concurrent branches always conflicted on merge (spec 202 Phase 5 against specs 206/207), a mutable `STATE.md` edited on `develop` gave last-writer-wins or a refused finish when sessions overlapped, and a table exposed to Prettier broke a strict gate test. Unique per-record paths never conflict on add-add merges, the ordered digest keeps `session:start` unchanged for the reading agent, and deleting a fragment replaces "never edit earlier rows" for graduation.

## Consequences

- `harness/bin/session-start.js` lists folders instead of parsing one file; collision suffixes (`-2`, `-3`, `-10`) sort numerically.
- Historical docs that cite the retired ledger path carry `<!-- lint-docs-ignore -->` on those lines.
- The reading agent or owner may delete graduated fragments; `STATE.md` curation stays an explicit `develop`-side edit.

## Alternatives rejected

- Git union merge drivers on the shared table: hides real conflicts and does not fix `STATE.md` races.
- JSONL or a single-file ledger: the same shared-append conflict remains.
- A real database for harness state: loses the git-tracked audit trail for a problem unique paths already solve.
