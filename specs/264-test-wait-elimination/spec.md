# Record: test-wait-elimination

**Spec**: `specs/264-test-wait-elimination`
**Mockup**: `(manual)`
**Created**: 2026-12-30
**Status**: Implemented (2026-12-30)
**Workflow**: record
**Surfaces**: none (internal, test harness and test files only)
**Default state**: No product setting or user-facing default changes; the wait guard runs through `npm run lint:test-waits` and `lint:all`.
**Visual evidence**: none (no UI, test harness and test files only)

## Sections

- Problem
- Method
- Evidence
- Outcome
- Files

## Problem

Tests carried fixed time sleeps (`waitForTimeout`, non-zero `setTimeout` sleeps and
`Atomics.wait`) that slowed suites and made timing behaviour flaky. This repo
record tracks phase 2 of private source spec 002, landed under a fresh spec
number after integrating `origin/develop`.

## Method

- Inventoried 204 fixed-wait rows across Jest, Playwright and E2E tests in
  `inventory.md`; classified each as replace-with-condition, delete or
  justify-allowlist.
- Removed 109 fixed waits (60,230 ms declared) across 85 changed test files,
  replacing them with condition/event waits and deleting redundant delays.
- Added `harness/checks/lint-test-waits.js` (`npm run lint:test-waits`, wired
  into `lint:all`) and `harness/config/test-wait-allowlist.json` with owner and
  reason for each retained wait; added `harness/tests/testWaitGuard.test.ts`.
- Integrated fresh `origin/develop` (`971213a`), renumbered the provisional spec
  folder from 002 to `specs/264-test-wait-elimination`, and allowlisted the
  fixed waits that landed on `develop` in specs 259 and 262.
- Verified whether the previously reported gate failures still reproduce on
  the merged tree before the full gate.

## Evidence

- `results.md` records focused suite timings, gate levels, and merged-tree
  checks for the previously reported failures.
- `review.md` records the bounded fresh review findings and resolutions.
- `inventory.md` records every baseline wait row and its classification.

## Outcome

The fixed test sleeps are removed or explicitly allowlisted with owner and
reason, and new unallowlisted fixed sleeps fail `lint:all`. Release, publish,
posting, claims and email remain held and unrun.

## Files

- `harness/checks/lint-test-waits.js`, `harness/config/test-wait-allowlist.json`
- `harness/tests/testWaitGuard.test.ts`
- `harness/docs/TESTING.md`, `harness/docs/WORKFLOW.md`, `package.json`
- `src/__tests__/e2e/*`, `src/__tests__/playwright/*`
- `specs/264-test-wait-elimination/*`
