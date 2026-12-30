# Spec 003 — Review (Flow harness slice)

## Scope

- Base SHA: `473ae4ffa0f7e8b37efc587abcf5cda23458a058` (`origin/develop`).
- Reviewed head: `29370892cc0a9dcfc022b05ac7a874ac7e3df916`.
- Changed files: `harness/config/validation.json`,
  `harness/lib/affectedTests.js`, `harness/lib/gateShard.js`,
  `harness/lib/prewarm.js`, `harness/lib/riskTier.js`,
  `harness/bin/affected-tests.js`, `harness/bin/gate-shard.js`,
  `harness/bin/prewarm.js`, `harness/bin/risk-tier.js`,
  `harness/tests/affectedTests.test.ts`, `harness/tests/gateShard.test.ts`,
  `harness/tests/prewarm.test.ts`, `harness/tests/riskTier.test.ts`,
  `specs/003-merge-queue/results.md`.

## Reviewer

One bounded fresh subagent (general reviewer, session
`ses_d38224bcfffekRF6nClXr2n0IN`) inspected the diff, harness helpers, shared
mapping and tests. It did not edit files and did not run the full gate.

## Findings and resolutions

- **High** `harness/lib/affectedTests.js` lines 343-346, 371-373, 378-382 — path-read
  and dynamic guardrail tests were omitted once any static importer existed.
  **Resolved:** switched import extraction to the TypeScript `preProcessFile`
  parser, added a text reference scan for changed paths, and added
  `alwaysAffectedJestPaths` (`src/__tests__/architecture/`) so repository
  guardrail suites run with source changes. Verified with tests and a direct
  selection of `src/shared/messageTypes.ts` (includes all 34 architecture
  suites, including `webviewSurfaceChrome.test.ts` and `importCycles.test.ts`).
- **Medium** `harness/config/validation.json` lines 66-75 — per-tier plans could
  diverge from the authoritative `always` list in
  `harness/config/validation.json` lines 2-8. **Resolved:** test, source and
  user-visible plans now include the full always levels;
  user-visible additionally includes `test:visual`. Tests assert the plans.
- **Medium** `harness/lib/affectedTests.js` lines 272-274 — parse errors forced only
  full Jest. **Resolved:** parse errors and unresolved non-asset internal
  imports now force full suites for Jest, Playwright and E2E.
- **Medium** `harness/lib/affectedTests.js` lines 148-157, 177-182 — unresolved
  internal imports were silently ignored. **Resolved:** real imports are
  extracted without fixture-string false positives; unresolved non-asset
  internal imports force full suites (covered by a unit test).
- **Medium** `harness/lib/prewarm.js` lines 108-111, 130-174 — busy check was a
  check-then-act race. **Resolved:** prewarm now acquires and releases the
  shared lifecycle queue, rechecks clean/branch after acquiring, and returns
  structured failures. Tests updated for the async flow.
- **Low** `harness/lib/prewarm.js` lines 130-141 — fetch relied on tracking-ref
  updates. **Resolved:** target is resolved from `FETCH_HEAD^{commit}` after
  fetch; fetch failure is covered by a test.
- **Low** `harness/bin/affected-tests.js` lines 28-36,
  `harness/bin/risk-tier.js` lines 29-37 — invalid `--base` returned an empty diff
  and success. **Resolved:** missing/flag-like values and git diff errors now
  fail with exit 1; `parseArgs` is covered by tests.
- **Low** `harness/bin/gate-shard.js` lines 28-30 — full-shard runs switched to
  Jest discovery. **Resolved:** always uses `--runTestsByPath`, chunking the
  path list when needed to stay below command-line limits.
- **Low** `harness/lib/gateShard.js` lines 15-21, 43 — unbounded shard count could
  allocate huge arrays. **Resolved:** capped at 10000; invalid/huge values are
  tested.
- **Low** `harness/config/validation.json` lines 43-50 — `src/extension.ts` was not
  user-visible. **Resolved:** classified as user-visible; tested.
- **Low** `harness/tests/prewarm.test.ts` lines 90-197,
  `harness/tests/gateShard.test.ts` lines 71-79 — coverage gaps. **Resolved:** added
  tests for ahead/diverged HEAD, `index.lock`, fetch failure, npm failure
  state, shard count cap and empty-shard JSON summary. Failure exit propagation
  through a real failing Jest shard remains covered by manual CLI smoke only.
- **Low** `harness/bin/prewarm.js` lines 36-39,
  `harness/lib/prewarm.js` lines 64, 112, 164 — non-refusal failures printed as
  refusals and git exceptions could escape. **Resolved:** CLI distinguishes
  refused vs failed, catches errors, and merge/fetch failures return structured
  results.

## Tests and residual risk

- Focused: 4 suites, 28 tests passed.
- Full harness: 46 suites, 527 tests passed.
- `npm run lint:all` passed.
- Residual: full `npm run gate` / Playwright / E2E and release/publish remain
  unrun (launch held). Dynamic requires are covered by path-reference and
  guardrail rules rather than execution; gate-shard failure exit propagation
  is verified by manual smoke, not a failing-suite unit test.
