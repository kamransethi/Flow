# Session audit: ses_d65775807ffdD7v2zPh05T6Kng

Assessment requested by the owner on 2026-12-22: mine the session transcript for
harness friction and decide what the harness should change. Evidence comes from
the OpenCode session store (`session_part` rows: 1172 tool results, 555
reasoning blocks, 5 text messages; 2026-12-21 21:45 to 2026-12-22 01:39 UTC).

## What the session was

- Title "Implement UX surface consistency spec 196"; agent `build`, model
  `deepseek-v4.1-flash`; one session spanning all five phases in five worktrees.
- 579 shell, 471 edit, 80 read, 35 write, 3 skill and 4 subagent (`flow-review`)
  calls; 3.6M input / 275K output / 219M cache-read tokens.
- Outcome `succeeded`: every phase merged, the final gate green and stamped on
  `develop` after one STATE.md budget fix.
- 134 failed tool results; 35 are benign `rg` no-match exit-1s in PowerShell
  pipelines, so about 99 real friction events.

## Failure taxonomy

| Cluster                                                                                                                                                                                                                                                                                           | Count                                           | What it cost                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------ |
| PowerShell encoding corruption: `Get-Content` ANSI read mojibaked em dashes in ADRs and docs; `Set-Content -Encoding utf8` added a BOM; one `edit` failed on a corrupted `oldString`; hand-rolled `.NET UTF8Encoding($false)` workarounds; one hand-written script hit a PowerShell `ParserError` | at least 10 events, phases 2 to 5               | roughly 45 minutes of debugging plus a file-by-file mojibake audit |
| ESLint/Prettier at commit: unformatted new or edited code; Prettier padded the ledger table and broke the exact header assertion in `harness/tests/factorySkills.test.ts` during the phase 2 gate                                                                                                 | 21 eslint, 14 prettier, 3 pre-commit rejections | one full gate re-run at phase 2                                    |
| `lint:untracked-imports` on new files not yet `git add`ed during phase 2 `lint:all`                                                                                                                                                                                                               | 1 pass, recurring across sessions               | one lint cycle                                                     |
| Timing flakes: `diagramCustomEditors.test.ts` async `fs.stat` race (second occurrence), the same race in the BPMN handler test (now `modelerHandler.test.ts`), the e2e standalone CSV render timeout under parallel load                                                                          | 3 events                                        | phase 1 and phase 2 gate re-runs                                   |
| STATE.md 40-line budget discovered at final-gate minute 2 (it reached 41 lines)                                                                                                                                                                                                                   | 1 event                                         | gate re-run and re-commit on `develop`                             |
| 7 pre-existing full-Playwright failures: toolbar-layout (3), settings (2), table-context-menu (1), block-properties-card Escape (1)                                                                                                                                                               | 7 tests                                         | full `test:playwright` cannot go green                             |
| Port conflicts: suites run sequentially to avoid them; the stale-port 4321 flake also hit spec 197 twice the same night                                                                                                                                                                           | reasoned workaround                             | serialized suites                                                  |
| `rg` no-match exit-1 noise in PowerShell pipelines                                                                                                                                                                                                                                                | 35 results                                      | failure-triage noise                                               |
| `acceptance:verify` reruns after shared-chrome edits, `lint:docs` marker placement, `EXTRA_HANDLER_FILES` registration                                                                                                                                                                            | recorded in the ledger                          | already graduation candidates                                      |

Fine-grained iteration failures, such as phase 3's six-fail `standalone .xlsx`
e2e loop while building the new dirty/save feature and mid-flight Jest or
typecheck failures on work-in-progress code, were normal development, not
harness friction.

## Findings and disposition

1. Encoding corruption is a check-shaped problem, not only a discipline line.
   Spec 199 adds `lint:encoding` (changed files only: U+FFFD and newly
   introduced BOM) to pre-commit and `lint:all`, plus the PowerShell/UTF-8
   discipline line in `WORKFLOW.md`.
2. STATE.md budget feedback arrives only at gate time. Spec 199 prints the line
   count in `session:start` once STATE.md reaches 36 of the 40 lines.
3. Stale flake guidance: the `diagramCustomEditors.test.ts` race was fixed with
   a poll loop during spec 196 phase 1 (the same loop lives in
   `src/__tests__/editor/handlers/modelerHandler.test.ts`), yet `STATE.md`
   still told agents to retry it. Spec 199 removes the retry line.
4. Lint error-message ergonomics: `check-untracked-imports.js` gains the
   `git add -N` intent-to-add hint, and the `lint-message-contracts.js`
   UNHANDLED fix block names `EXTRA_HANDLER_FILES`. Both are spec 199.
5. Long single-session runs: 1172 tool calls, 3.6M input tokens and about 4
   hours across five phases, against the documented norm of short agents with
   handoffs. Owner decision: codify one session per phase in `WORKFLOW.md`
   (spec 199).
6. The ledger is a shared-append magnet: phase 2's Prettier alignment broke a
   strict test and spec 197's finish conflicted on it the same day. Not in
   spec 199; it stays a `STATE.md` Next graduation item for the owner.
7. The 7 pre-existing full-Playwright failures and the `rg` no-match line are
   not in spec 199 (owner deferred); recorded here for the Next list.

## What the harness got right

The per-phase `flow-review`, the append-only ledger rows and the gate flake
discipline held; each phase recorded its failures honestly. The spec 197 digest
would have surfaced `lint:docs`, `acceptance:verify`, `lint:message-contracts`
and `lint:arch` automatically at the next session start.
