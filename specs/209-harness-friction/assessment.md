# Harness friction — spec 202 Phases 1–5 and their flow-review sessions

Source: condensed transcripts of the nine spec-202 sessions (Phases 1–5 plus their flow-review runs), exported from the local OpenCode session database (`session_v2` rows whose `directory` is the phase worktree, `session_part` joined in order) and cross-checked against `harness/state/HARNESS-FEEDBACK.md` and `harness/state/STATE.md`. The transcript export was scratch and is not retained; line references below point into that export and the sessions can be re-exported the same way. This file keeps the evidence quotes, so the findings stay verifiable without the transcripts. <!-- lint-docs-ignore -->

## New friction (ranked)

1. **Fresh wave worktrees have no `tmp` scratch directory, so redirection fails or scratch files land at the repo root**
   - Phases: 1, 2, 3, 4 (5 of 5 worktrees affected or worked around it).
   - Evidence: p1:437–451 `out-file : Could not find a part of the path ...\worktrees\spec-202-p1-correlation` (the missing scratch segment before `gate-spec-202-p1.log`); p3:1833–1847 same; p4:1927–1950 same. p2 avoided the scratch directory by writing `tmp-phase2-jest.log` and `tmp-gate.log` at the repo root (p2:3905, 4834, 4932, 5041). The untracked root log made `npm run gate` report `gate: passed, but the tree has uncommitted changes, so nothing was stamped` (p2:5057), forcing log cleanup and a second full gate run; the log was also visible to the reviewer (review-p2:501, 525).
   - Cost: one wasted call in p1/p3/p4; extra cleanup calls, a ~6-minute full gate rerun and reviewer noise in p2.
   - Root cause: `git worktree add` does not bring the gitignored `tmp` scratch directory that agents are told to redirect logs to.
   - Fix: create the `tmp` directory inside every new worktree in the worktree-creation path (`feature:start` / `wave:next` / `wave:start`), and keep logs out of the repo root.

2. **Windows PowerShell command syntax trips main agents and flow-review subagents**
   - Phases: all five main sessions, review-p2, review-p3, review-p4.
   - Evidence: `&&` rejected (review-p2:42, review-p4:39); `head`/`sed`/`wc`/`grep` not found (p2:213, 744, 753; review-p2:391; review-p3:215, 223, 237, 251); unquoted globs passed to `rg` fail with `os error 123` / `The filename, directory name, or volume label syntax is incorrect` (p4:709; p5:669, 693, 1127; review-p3:312, 528, 630; review-p4:1375).
   - Cost: 1–6 wasted calls per session; in bounded reviewer sessions (~35–40 call budget) this is up to ~15% of the budget spent on non-review failures.
   - Root cause: agents assume a POSIX shell or forget to pass globs with `-g`; the factory host is Windows PowerShell 5.1.
   - Fix: add one explicit line to the `flow-review` skill/brief and the Windows tooling note (TESTING/AGENTS): "Host shell is Windows PowerShell 5.1: no `&&`, `sed`, `head`, `wc`; use `;`, the read/grep tools, or `rg -g '<glob>'` — never bare `*.ts` arguments to `rg`."

3. **Flaky gate levels and gate length force repeated full (~6–10 min) gate runs**
   - Phases: 2, 5.
   - Evidence: p2 gate failed on E2E smoke `21-copy-paste-markdown.spec.ts` ("Paste as markdown inserts real nodes..." timeout, p2:4968–4995); the same spec passed on matched rerun; p2 then needed two more full gate runs because the first rerun was not stamped (finding 1). p5 hit a transient Jest `gitSyncService.realgit.test.ts` `runGitSync still pending` timeout under the parallel gate run (p5:2755) and a prior Playwright port failure; p5's `npm run gate` also exceeded the 600 s foreground timeout and was moved to the background (p5:2503).
   - Cost: each flake costs a full gate rerun; the gate can block the shell for >10 minutes.
   - Root cause: timing-sensitive tests (clipboard E2E, real-git timeout) run inside the all-or-nothing gate; gate total wall time on Windows is near/over the default 600 s tool timeout. Playwright port refusal is already in STATE decisions; the clipboard and realgit flakes are not.
   - Fix: fix the two flaky specs (wait on clipboard/editor state in 21-copy-paste; raise/isolate the realgit timeout or run that suite serially) and document that `npm run gate` on Windows should be launched backgrounded with its log in the worktree `tmp` scratch directory rather than assumed <10 min.

4. **`wave:finish` merge failure gives no conflict detail, and its failure-mark commit can itself fail under pre-commit**
   - Phases: 2, 5.
   - Evidence: p2:5103–5149 `Merging spec-202-p2-pipeline into develop failed; the merge was aborted` with no conflicted file names, leaving the agent guessing; p5:2860 `develop has uncommitted changes ... nothing was merged`, plus `wave:finish: Command failed: git commit -q -m chore(waves): fail spec-202-p5 -- harness/config/waves.json` rejected by pre-commit because of a stale `LinkedContentNode.ts` `eslint:max-lines` baseline on develop (p5:2806–2860), leaving `M harness/config/waves.json` staged on develop. p5:3223 gives only `Command failed: git merge --no-edit spec-202-p5-visibility`.
   - Cost: several diagnostic calls, chain stopped until owner/manual recovery, staged manifest left behind.
   - Root cause: `finish-feature`/`wave-finish` prints only the git error, not `git status`/conflicted paths; the failure-marking commit runs normal pre-commit hooks on a dirty/unrelated develop tree.
   - Fix: on merge failure print `git status --short` and `git diff --name-only --diff-filter=U` before aborting; when the failure-mark commit is rejected by hooks, unstage the manifest and print the exact remediation command; tell the agent the remediation in the wave log.

5. **Append-only `HARNESS-FEEDBACK.md` table conflicts on merge into `develop`**
   - Phases: 5 confirmed; 2 probable (merge failed with no detail after spec 204/205 rows landed on develop).
   - Evidence: p5:3272 `CONFLICT (content): Merge conflict in harness/state/HARNESS-FEEDBACK.md`; manual merge kept both rows (`d3a245d`, p5:3313–3401); p2:5101–5149 failed merge right after other spec rows merged to develop (`40e2cc3`, `21a126f`). <!-- lint-docs-ignore -->
   - Cost: manual conflict resolution and a re-gate; also already named in STATE Next (spec 199 audit) and related ledger rows for Prettier/UTF-8 corruption.
   - Root cause: every finishing agent appends to the same last line of one tracked table.
   - Fix: store one feedback fragment per wave under `harness/state/feedback/<date>-<wave-id>.md` (unique filename, never edited after write) and have `session:start` read the folder; this removes the shared-line conflict without changing the ledger semantics. <!-- lint-docs-ignore -->

6. **Successful `git commit` reports exit code 1 under PowerShell because pre-commit writes to stderr**
   - Phases: 1, 2, 5 (and every commit tool call shows NativeCommandError boilerplate).
   - Evidence: p1:405–431 and p2:4927–4930 ("Commit succeeded despite exit 1 due PowerShell stderr?"), p5:2503–2506.
   - Cost: extra `git status`/`git log` verification calls and a real risk of an agent retrying an already-successful commit; the `Exit code: 1` also masks real hook failures in the same transcript.
   - Root cause: Node.js warning output on stderr (e.g. the `node:sqlite` ExperimentalWarning printed by harness scripts) plus `2>&1` NativeCommandError behavior.
   - Fix: set `NODE_NO_WARNINGS=1` in the pre-commit hook so Node progress/warning noise never reaches stderr, and document the PowerShell stderr caveat in WORKFLOW.

7. **`codegraph` is referenced as a blocker in AGENTS.md but was not installed on this host**
   - Phase: 5.
   - Evidence: p5:1298–1310 `codegraph status` → `The term 'codegraph' is not recognized...`, then falls back to `rg`.
   - Cost: one probing call when an agent follows AGENTS literally; inconsistent behavior across sessions (most just skip it).
   - Fix: installed on the host since (1.6.7, indexed); keep the "skip if not installed and use `rg`" wording, and ignore the `.codegraph/` index directory so an untracked index never blocks gate stamping.

## Already in HARNESS-FEEDBACK.md

- 800-line ESLint cap + layer import limits (Phase 5 row, ledger line 31): p5 hit `File has too many lines (849). Maximum allowed is 800` (p5:1786) and extracted `linkIntegrityApply.ts` / `src/core/documentEditQueue.ts`.
- Shared webview/token/component changes invalidate acceptance surface hashes across specs (ledger lines 11, 12, 24, 28): p5 merge brought spec 205's webview change and gate failed `lint:acceptance` for specs 181 and 191 (p5:3480–3590); STATE line 7 records spec 206 refreshing them.
- `lint:docs` path/marker strictness (ledger lines 8, 9, 11, 22): p3 review.md's illustrative docs path in a code span was flagged as a broken reference (p3:2755), costing an edit and lint rerun.
- Prettier on edited harness tests and the feedback table (ledger lines 7, 11, 14, 21): p1:333–340, p3:1910, p4:1988–1998.
- `git add` new files before untracked-imports/review (ledger lines 7, 16): p4 ran `git add -N` on the new integration test before lint/review.
- Stale baseline entries after removing prompts/notifications (ledger lines 15, 25, 31): phases 2, 3, 5 removed `raw-post-message`/`show-message` baseline entries.
- PowerShell UTF-8/encoding corruption when editing state/ledger (ledger lines 13, 22): no new corruption in these transcripts; mojibake seen in tool output was console-display only (review-p5:371).

## Suspicious but unconfirmed

- Exact conflict file for p2's `wave:finish` failure was never printed; the shared `HARNESS-FEEDBACK.md` append is the likely candidate given p5's identical failure, but unverified.
- Shared Jest mock fragility: in p2 a test failed only when run after another test because `jest.restoreAllMocks()` did not restore `vscode.workspace.getConfiguration` (a `jest.fn` in `src/__mocks__/vscode.ts`); cost several isolation calls (p2:4288–4380). Could be a shared mock-helper ergonomics note.
- Flaky timing windows in new integration tests (20 ms correlation window shorter than watcher debounce under load, p2:4541; review-p2:610) cost reruns, but this is test-design rather than harness tooling.
- "No worktree was finished." printed after fast-forward merges (p1:481, p3:2865, p4:2575) confused each agent briefly; wording only.
- Wrapped `rg` calls with no matches return `Exit code: 1` and appear as `[ok]`/tool errors; STATE Next already lists the "rg no-match discipline" audit item.

## Notes on existing merge/state collision issues

- The phase chain assumes `develop` is quiet: while p5 ran, spec 205 merged `4ffd71d` and the owner had dirty files + staged `harness/config/waves.json` in the main checkout. `wave:finish` refused with "develop has uncommitted changes... nothing was merged", and its own failure-mark commit was rejected by pre-commit on develop's stale `LinkedContentNode.ts` baseline (p5:2780–2900).
- After the owner committed/pushed develop, retrying `wave:finish` hit the `HARNESS-FEEDBACK.md` append conflict; resolving it required merging `develop` into the phase branch, resolving both rows, and re-running the gate on the merge commit (p5:3200–3560). That merged gate then failed only on develop-brought acceptance drift for specs 181/191, so the phase stayed unmerged and the chain stopped until the owner fixed develop.
- p2 hit the same finish boundary earlier: merge of `spec-202-p2-pipeline` into a develop that had moved on (`21a126f`, `40e2cc3`) was aborted with no details; per the wave rules the agent did not retry, leaving the worktree at `a5ce6c9` and the chain stopped (p2:5103–5149).
- Consequence: sequential phases in one wave merge cleanly (p1/p3/p4 fast-forward, duplicate tests skipped), but any concurrent spec merging into develop or editing `HARNESS-FEEDBACK.md`/`STATE.md` can halt the wave at `wave:finish` with little diagnostic output. Per-wave feedback fragments plus richer merge-failure output (finding 4) are the two smallest mitigations; the existing `harness/config/waves.json` manifest already records failures and keeps the worktree for rerun.
- Observed after the fact in the main checkout: another running session pruned the shared `tmp` scratch (transcript export included) while this analysis was being reviewed — the same shared-mutable-state collision class, now also affecting scratch rather than only tracked state files. A PowerShell 5.1 `Get-Content`/`Set-Content` pass also corrupted the first draft of this spec folder's files (mojibake plus BOM) exactly as ledger rows 13 and 22 record for earlier sessions; the files were repaired before committing.
