# Review — harness-friction (spec 209)

- **Scope**: commits `71cc277..49d7bac` on `209-harness-friction` (base `71cc277` on `develop`), plus the review-fix commit that follows; 88 files changed across `harness/`, `.opencode/`, `docs/adr/`, `specs/` and two test specs.
- **Reviewer**: one bounded fresh `flow-review` subagent (read-only brief, no nested agents), 2026-12-22. Report-only; no implementation by the reviewer.
- **Files inspected**: `specs/209-harness-friction/{spec,plan,tasks,assessment}.md`; the full diff for `harness/bin/{start-feature,session-start,gate,finish-feature,wave-finish,chain-next}.js`, `harness/lib/{gate,finishFeature,waveRunner,gitPush,sessionState,scratch}.js`, `harness/githooks/pre-commit`, `.gitignore`, `harness/state/{STATE.md,feedback/,handoffs/}`, guidance/doc edits (`AGENTS.md`, `harness/docs/WORKFLOW.md`, `harness/HARNESS.md`, `harness/README.md`, `.opencode/agents/flow-wave.md`, `.agents/skills/{flow-build,flow-review}/SKILL.md`), historical marker edits, and the harness/E2E/realgit tests.

## Findings and resolutions

1. **[high] `harness/lib/waveRunner.js` — rejected manifest commit was swallowed by `runNext`/`runFinish`** (`:153-175`, `:320`, `:448`): `commitManifest` returned `false`, so a hook-rejected `start` commit still created the worktree and a rejected `complete` commit still reported done, pushed and started the next wave.
   - **Resolved**: `commitManifest` now throws with the remediation after unstaging; `runNext` and `runFinish` propagate the error before creating the worktree / pushing / starting the next entry; `markFailed` catches and logs a failed failure-mark commit so the original error is never masked. Tests in `harness/tests/waveRunner.test.ts`: rejected failure-mark, rejected start (no startFeature call, nothing staged), rejected complete (no next wave, nothing staged).
2. **[medium] `harness/lib/gitPush.js` — pull-recovery failure detail lost, base could be left mid-merge**: the original push rejection was thrown without the pull failure, and recovery text could not work while a merge was in progress.
   - **Resolved**: `pullFailure` is captured and appended with `Resolve the conflict or abort the merge (git merge --abort) in <repo> before pushing again.`; test asserts the full message and that no force flags are used.
3. **[medium] Active ADRs still named the retired ledger/handoff homes and no ADR recorded the storage move** (`docs/adr/0019-harness-lifecycle-and-acceptance.md`, `docs/adr/0029-one-home-per-record.md`): lint-ignore markers only hid the paths.
   - **Resolved**: added `docs/adr/0034-harness-state-fragments.md` (`status: active`, amends 0019 and 0029) describing the per-run fragment homes; updated the active Rule/lifecycle lines in ADR 0019 and 0029 to the new homes and removed their ignore markers; regenerated `docs/adr/README.md` and `adr-catalog.tsv` (34 ADRs).
4. **[low] `commitManifest` message details** — unbalanced parenthesis with non-empty detail and "unstaged" claimed even if `reset` failed.
   - **Resolved**: balanced `(pre-commit rejected it:\n… )`; only asserts unstaged when `git reset` succeeded, otherwise prints the exact reset command.
5. **[low] `session-start.js` — `mkdirSync(tmp)` outside try**: a read-only checkout would replace all session state with the error line.
   - **Resolved**: best-effort `try/catch`; state always prints.
6. **[low] Lexical fragment sort breaks `-2`/`-10` collision ordering**.
   - **Resolved**: `compareFragmentNames` in `harness/lib/sessionState.js` orders base name first then numeric suffix; used by both folder readers; test in `sessionStart.test.ts`.
7. **[low] Test sufficiency** — `bin/gate.js` output not exercised; `.gitignore` asserted by regex only; no committed migration/format self-check.
   - **Resolved**: `gate()` accepts injected `gatePassed`/`runGate` so `gate.test.ts` asserts the dirty-tree refusal names `?? b.txt`; `harnessHygiene.test.ts` asserts `git check-ignore -q .codegraph/index` exits 0 and that every feedback fragment holds exactly one unique table row with non-empty handoff fragments.
8. **[low] Handoff fragment made premature claims** ("Tasks T001–T018 checked; review in `review.md`").
   - **Resolved**: all tasks are checked and this artifact exists before the final commit that carries the fragment.

## Tests and checks run

- `npm run lint:all` — exit 0 (after ADR catalog regeneration and review fixes).
- `npm run test:harness` — 37 suites / 447 tests passed on the final commit (443 before the review fixes; the added assertions cover the review-fix paths).
- `src/__tests__/features/gitSync/gitSyncService.realgit.test.ts` — 7 passed, twice consecutively.
- `src/__tests__/e2e/21-copy-paste-markdown.spec.ts` — 4 passed, twice consecutively (headless Electron E2E, after `build:debug`).
- Migration self-check (one-off, run at migration time): base ledger rows 25 → fragments 25, missing 0 (every row verbatim, one per file); `STATE.md` dated `## Now` bullets 12 → 12 handoff fragments; curated `STATE.md` 29 lines (budget 40).
- AC-009 manual PowerShell check: `git commit` exit code `0` with the new hook, and no `ExperimentalWarning`/Node-warning stderr in the commit log; hook progress still appears (displayed as NativeCommandError text by PowerShell, not an exit failure).
- Full `npm run gate` runs on the final committed HEAD after this artifact (documentation + harness changes trigger the full tier): `build:debug`, `lint:all`, Jest, Playwright `@smoke`, E2E `@smoke` with `FLOW_PW_PORT=4399`.

## Residual risk

- The reviewer did not rerun builds/tests/lints (report-only brief); the checks above were rerun by the implementer after fixes.
- `pushBranch` conflict recovery and the hook-rejection paths are covered by unit tests with fakes/real git fixtures, not against a real remote race or a dirty concurrent `develop`.
- `STATE.md` curation is still a `develop`-side edit by convention; concurrent curation can still conflict, now on a much smaller curated file rather than a dated log.
