# Spec 003 — Merge-queue optimizations (Flow harness slice)

Branch: `merge-queue-optimizations`, cut from `origin/develop` at `473ae4f`.
This slice is implemented on the branch only: no merge to `develop`, no
publish, and no release launch. Spec 003 lives in flow-ops-private; this file
records the Flow harness slice evidence.

## What was built

- **Shared mapping**: `harness/config/validation.json` gained `riskTiers`
  (tier rules, fallback and per-tier gate plans) and `affectedTests` (Jest /
  Playwright / E2E roots, suffixes, path aliases and broad bundled paths), so
  the mapping is one JSON file shared by the new helpers.
- **Affected-tests selector**: `harness/lib/affectedTests.js` and
  `harness/bin/affected-tests.js [--json] [--base origin/develop]`. Resolves
  relative imports and `@shared/`, `@core/`, `@editor/`, `@features/`,
  `@webview/` aliases through the TypeScript import preprocessor; scans suite
  text for path references; always includes configured repository guardrail
  suites (`src/__tests__/architecture/`) on source changes; maps snapshots,
  specs and test helpers by path; falls back to the full runner suite when
  mapping is uncertain (unimported or unreferenced source, unimported test
  asset, unresolved internal import, docs, unknown path, empty diff). Bundled
  `src/` and `scripts/` paths map to the full browser/E2E suites explicitly and
  are marked `full: true` with `fallback: false`.
- **Deterministic Jest shard runner**: `harness/lib/gateShard.js` and
  `harness/bin/gate-shard.js --shard i/n`. Shard assignment is
  `sha256(normalized suite path)[0..16) mod n + 1` (capped at 10000 shards),
  so the same suite list and shard count give the same buckets on every
  machine. The CLI always runs `--runTestsByPath` for the selected shard
  (chunking long path lists), streams Jest output to stderr, prints a JSON
  summary to stdout and exits with Jest's status (2 for invalid arguments).
- **Pre-warm**: `harness/lib/prewarm.js` and `harness/bin/prewarm.js
  [--base origin/develop]`. Refuses a dirty tree, a busy lifecycle queue, a
  feature branch, a present `index.lock`, and a non-fast-forwardable HEAD;
  acquires and releases the shared lifecycle queue around the work; fetches
  and fast-forwards `develop` (or detached HEAD) to `origin/develop` via
  `FETCH_HEAD`; runs `npm ci --no-audit --no-fund` only when the normalized
  `package-lock.json` SHA-256 changed or `node_modules` is missing. The last
  hash is stored in the checkout's git dir, not in the worktree.
- **Risk tiers**: `harness/lib/riskTier.js` and `harness/bin/risk-tier.js
  [--json] [--base origin/develop]`. Tiers are `docs < test < source <
  user-visible`, taking the highest tier across changed files; unknown paths
  fall back to `user-visible`. Plans come from the shared JSON: docs uses the
  documentation levels, test/source use the authoritative always levels,
  user-visible adds `test:visual`.
- **Unit tests**: `harness/tests/affectedTests.test.ts`,
  `harness/tests/gateShard.test.ts`, `harness/tests/riskTier.test.ts`,
  `harness/tests/prewarm.test.ts`. Review record:
  `specs/003-merge-queue/review.md`.

## Evidence

- Focused Jest: `npx jest harness/tests/affectedTests.test.ts
  harness/tests/gateShard.test.ts harness/tests/riskTier.test.ts
  harness/tests/prewarm.test.ts --runInBand` — 4 suites, 28 tests passed.
- Full harness Jest: `npm run test:harness -- --runInBand` — 46 suites, 527
  tests passed (~44s).
- Lint: `npm run lint:all` passed (typecheck, eslint, css/tokens, circular
  checks, architecture, docs/specs/acceptance/evals, untracked imports,
  encoding, ratchet and dead-code), including the independent-review fixes.
- Direct ESLint on the new harness JS and test files passed with
  `--max-warnings 0`.
- Independent review: `specs/003-merge-queue/review.md` (one bounded fresh
  reviewer; all findings resolved in the follow-up commit).
- CLI smoke on this branch:
  - `node harness/bin/risk-tier.js --json`: tier `source`, 15 changed files
    classified (9 source, 4 test, 2 docs), plan
    `["build:debug","lint:all","test","test:playwright:smoke","test:e2e:smoke"]`.
  - `node harness/bin/affected-tests.js --json`: 15 changed files, Jest
    fallback to all 901 suites because documentation changes may be read by
    repository tests; Playwright/E2E empty because no browser/E2E path changed.
    The fallback is the intended safe behavior.
  - `node harness/bin/gate-shard.js --shard 3512/5000`: ran exactly
    `harness/tests/validation.test.ts` (1 suite, 4 tests passed), exit 0, JSON
    summary printed.
  - `node harness/bin/gate-shard.js --shard 0/2`: exit 2, invalid shard index.
  - Empty-shard JSON summary is covered by `harness/tests/gateShard.test.ts`;
    direct selection of `src/shared/messageTypes.ts` returns 471 suites
    including all 34 architecture guardrails.

## Residuals

- Full `npm run gate` (Playwright `@smoke` and E2E `@smoke`) and release/publish
  were not run; launch is held by instruction. Focused tests and `lint:all`
  cover the new harness logic.
- Affected-test mapping for harness tests that require modules via path strings
  relies on the path-reference scan; dynamic requires without a literal path
  still fall back to the full Jest suite.
- `prewarm` was exercised in isolated temp git repos with an injected npm
  runner, not against the canonical checkout, to avoid moving the local
  `develop` branch.
