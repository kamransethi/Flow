# Review: spec 197 — harness feedback digest

## Scope

- Base SHA `48b3ae8` → reviewed head `8caf62a` in `.opencode/worktrees/harness-feedback-digest` (post-review fixes committed after `8caf62a`).
- Changed: `harness/lib/sessionState.js`, `harness/bin/session-start.js`, `harness/tests/sessionStart.test.ts`, `harness/tests/factorySkills.test.ts`, `harness/HARNESS.md`, `harness/docs/WORKFLOW.md`, `harness/README.md`, `harness/state/HARNESS-FEEDBACK.md` (header prose only; rows untouched), `specs/197-harness-feedback-digest/*`. <!-- lint-docs-ignore -->

## Reviewer

Fresh bounded subagent (session `ses_d64bdb6c9ffeLLL0ElOLTvWRsj`), report-only. Inspected the full diff, both callers of `buildSessionContext`, the ledger, ADR 0029, and probed `buildFeedbackDigest` edge cases directly (separators, dedupe, prose tokens, CRLF, missing script names).

## Findings and resolutions

- **Medium** `harness/HARNESS.md:110` — Commands table still described the old `session:start` output. **Fixed**: row now names state, branch notes and the digest.
- **Low** `harness/lib/sessionState.js` — separator exclusion missed colon alignment (`| :--- |`), which would print as a data row. **Fixed**: regex covers `:-{2,}`/`-{2,}`; the test fixture now uses a colon separator so every row-level test regression-covers it.
- **Low** per-row id dedupe and the empty-file "is missing." branch were probe-verified only. **Fixed**: both now have tests.
- **Low** `buildFeedbackDigest` export and its `recent` param had no external caller. **Fixed**: unexported, param inlined (`rows.slice(-3)`); test type pruned. (Removing the param also caught a dangling `recent` reference before commit.)
- **Low** docs listed the digest before branch notes while output order is STATE.md → branch notes → digest. **Fixed** in `harness/HARNESS.md` step 1 and `harness/README.md`.
- **Low, deferred** `harness/bin/session-start.js` — a failed `package.json` read/parse silently drops candidates while rows still print. Fails safe toward no candidates; accepted.
- **Low, deferred** `docs/adr/0019-harness-lifecycle-and-acceptance.md:34` still describes the old output; historical ADR, already amended without rewriting. Accepted.

## Tests run

- `npx jest harness/tests/sessionStart.test.ts harness/tests/factorySkills.test.ts` — 15/15 → 17/17 after the fix commit.
- `npm run lint:docs` — OK (118 files).
- Live `node harness/bin/session-start.js --no-clean` — printed the digest with three graduation candidates (`acceptance:verify`, `lint:docs`, `lint:message-contracts` — 2 rows each); unrelated worktrees untouched.

## Residual risk

- The full `npm run gate` (including `lint:specs`/`lint:acceptance` and E2E smoke) ran after this review, not before it. Repeat detection matches exact colon-form npm script ids; prose-only friction never flags (by design).
