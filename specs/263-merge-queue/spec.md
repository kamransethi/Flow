# Record: merge-queue

**Spec**: `263-merge-queue`
**Mockup**: `(manual)`
**Created**: 2026-12-30
**Status**: Implemented (2026-12-30)
**Workflow**: record
**Surfaces**: none (internal, harness scripts and config only)
**Default state**: Harness CLIs are invoked explicitly by developers; no product setting or user-facing default changes.
**Visual evidence**: none (no UI, harness scripts and config only)

## Sections

- Problem
- Method
- Evidence
- Outcome
- Files

## Problem

The Flow harness needs merge-queue building blocks for a private merge-queue
spec (source spec 003): a shared risk-tier and affected-test mapping, an
affected-test selector, deterministic Jest sharding, a pre-warm helper and a
risk-tier CLI. The slice must land without a release launch, publish, post,
claim or email.

## Method

- Added `riskTiers` and `affectedTests` to `harness/config/validation.json`.
- Implemented `harness/lib/affectedTests.js`, `riskTier.js`, `gateShard.js`,
  `prewarm.js` and their bin entry points.
- Added focused unit tests under `harness/tests/` and recorded independent
  review findings and resolutions in `specs/263-merge-queue/review.md`.
- Integrated fresh `origin/develop` (`530d32c`) and renumbered the provisional
  spec folder from `specs/003-merge-queue` to `specs/263-merge-queue`.
- Ran the full gate on the merged tree, merged into `develop`, pushed and
  verified `develop` matches `origin/develop`.

## Evidence

- `specs/263-merge-queue/results.md` records implementation, focused tests,
  harness tests, lint and CLI smoke evidence.
- `specs/263-merge-queue/review.md` records the bounded fresh review and its
  resolved High/Medium/Low findings.
- Full `npm run gate` passed on the merged tree; launch remained held.

## Outcome

The Flow harness slice is implemented, reviewed and merged. Release, publish,
posting, claims and email remain out of scope and unrun.

## Files

- `harness/config/validation.json`
- `harness/lib/affectedTests.js`, `harness/lib/riskTier.js`,
  `harness/lib/gateShard.js`, `harness/lib/prewarm.js`
- `harness/bin/affected-tests.js`, `harness/bin/risk-tier.js`,
  `harness/bin/gate-shard.js`, `harness/bin/prewarm.js`
- `harness/tests/affectedTests.test.ts`, `harness/tests/riskTier.test.ts`,
  `harness/tests/gateShard.test.ts`, `harness/tests/prewarm.test.ts`
- `specs/263-merge-queue/*`
