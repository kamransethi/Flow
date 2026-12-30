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
  `@webview/` aliases through the import graph; maps snapshots, specs and
  test helpers by path; falls back to the full runner suite when mapping is
  uncertain (unimported source, unimported test asset, docs, unknown path, empty
  diff). Bundled `src/` and `scripts/` paths map to the full browser/E2E suites
  explicitly and are marked `full: true` with `fallback: false`.
- **Deterministic Jest shard runner**: `harness/lib/gateShard.js` and
  `harness/bin/gate-shard.js --shard i/n`. Shard assignment is
  `sha256(normalized suite path)[0..16) mod n + 1`, so the same suite list and
  shard count give the same buckets on every machine. The CLI runs
  `--runTestsByPath` for the selected shard, streams Jest output to stderr,
  prints a JSON summary to stdout and exits with Jest's status (2 for invalid
  arguments).
- **Pre-warm**: `harness/lib/prewarm.js` and `harness/bin/prewarm.js
  [--base origin/develop]`. Refuses a dirty tree, a busy lifecycle queue, a
  feature branch, a present `index.lock`, and a non-fast-forwardable HEAD;
  fetches and fast-forwards `develop` (or detached HEAD) to `origin/develop`;
  runs `npm ci --no-audit --no-fund` only when the normalized
  `package-lock.json` SHA-256 changed or `node_modules` is missing. The last
  hash is stored in the checkout's git dir, not in the worktree.
- **Risk tiers**: `harness/lib/riskTier.js` and `harness/bin/risk-tier.js
  [--json] [--base origin/develop]`. Tiers are `docs < test < source <
  user-visible`, taking the highest tier across changed files; unknown paths
  fall back to `user-visible`. Plans come from the shared JSON: docs uses the
  documentation levels, test uses `lint:all` + `test`, source uses
  `build:debug` + `lint:all` + `test`, user-visible uses the full smoke/visual
  gate plan.
- **Unit tests**: `harness/tests/affectedTests.test.ts`,
  `harness/tests/gateShard.test.ts`, `harness/tests/riskTier.test.ts`,
  `harness/tests/prewarm.test.ts`.

## Evidence

- Focused Jest: `npx jest harness/tests/affectedTests.test.ts
  harness/tests/gateShard.test.ts harness/tests/riskTier.test.ts
  harness/tests/prewarm.test.ts --runInBand` — 4 suites, 21 tests passed.
- Full harness Jest: `npm run test:harness -- --runInBand` — 46 suites, 520
  tests passed (~43s).
- Lint: `npm run lint:all` passed (typecheck, eslint, css/tokens, circular
  checks, architecture, docs/specs/acceptance/evals, untracked imports,
  encoding, ratchet and dead-code).
- Direct ESLint on the eight new harness JS files passed with `--max-warnings 0`
  after the committed formatting fix.
- CLI smoke on this branch (commit `e014b5c`):
  - `node harness/bin/risk-tier.js --json`: tier `source`, 13 changed files
    classified (9 source, 4 test), plan `["build:debug","lint:all","test"]`.
  - `node harness/bin/affected-tests.js --json`: 13 changed files, Jest
    fallback to all 901 suites because the new harness files are loaded through
    dynamic `path.join` requires that the static import graph cannot resolve;
    Playwright/E2E empty because no browser/E2E path changed. The fallback is
    the intended safe behavior.
  - `node harness/bin/gate-shard.js --shard 3512/5000`: ran exactly
    `harness/tests/validation.test.ts` (1 suite, 4 tests passed), exit 0, JSON
    summary printed.
  - `node harness/bin/gate-shard.js --shard 0/2`: exit 2, invalid shard index.
  - `node harness/bin/gate-shard.js --shard 100000/100000`: empty shard, JSON
    summary with `selectedSuites: 0`, exit 0, 901 total suites discovered.

## Residuals

- Full `npm run gate` (Playwright `@smoke` and E2E `@smoke`) and release/publish
  were not run; launch is held by instruction. Focused tests and `lint:all`
  cover the new harness logic.
- Affected-test mapping for harness tests that require modules via path strings
  intentionally falls back to the full Jest suite; it does not execute dynamic
  requires.
- `prewarm` was exercised in isolated temp git repos with an injected npm
  runner, not against the canonical checkout, to avoid moving the local
  `develop` branch.
