# Review — left-panel-cockpit (spec 267)

- **Scope**: `git diff 15e721d404373b0343f003677b2b6d8cdb589ffa..2d1bfd1` (base `origin/develop`, spec scaffold `f253a06`, implementation `e799f4c`, acceptance refresh `a076925`, review fixes `2d1bfd1`).
- **Reviewer**: fresh bounded general subagent session `ses_d36871a5dffeZaQ5gYtXwQcKls` (read-only review, no edits); re-reviewed fixes in the same session.
- **Files inspected**: spec/plan, `homeSources.ts`, `homeSnapshot.ts`, `homeLeftPanelModel.ts`, `homePipelineModel.ts`, `homeStatusWrite.ts`, `flowHome.ts`, `flowHomeView.ts`, `homePayloads.ts`, `statusPipeline.ts`, `LeftPanel.tsx`, `FlowHomeApp.tsx`, `homeActions.ts`, home CSS, migration state files, tests and acceptance evidence.

## Round 1 findings and resolutions

| Severity | Finding                                                                                                                                                          | Resolution                                                                                                                                                                                                                  |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| high     | Pipeline/Docs read `status`/`owner` from the KG properties table, which is only refreshed with `includeProperties: true` when the KG is active.                  | Fixed in `2d1bfd1`: `readPipelineData` reads each Markdown file's frontmatter directly (`extractFrontmatter`/`parseFrontmatter`) and `hasFrontmatter`; tests cover an empty properties table and immediate post-write read. |
| medium   | `HOME_SET_STATUS` had only relative `notePath`, resolved against active-note workspace in multi-root.                                                            | Fixed: both status messages carry `workspacePath`, validated against the last snapshot workspace and open workspace folders; note paths are normalised before `writeSheetProperty`; mismatch/traversal/non-md tests added.  |
| medium   | Spec FR-011 migration table disagreed with D9/code.                                                                                                              | Fixed: FR-011 and D9 now both document `attention/get-started/health → inbox`, `create → docs`, legacy tabs `skills → docs`, `setup → inbox`.                                                                               |
| medium   | Repeated undo after two writes to one file conflicted because earlier `afterMtimeMs` was stale.                                                                  | Fixed: successful restore updates earlier same-file undo entries' mtimes; two-step undo test added.                                                                                                                         |
| medium   | Overlap with unmerged `home-share-flag` branch (spec 266).                                                                                                       | Merge-time coordination note: keep its `shareEnabled`/`homeShareEnabled` gates and source gating, keep this branch's tier-1 `readHomeBadge` (replacing its share-based badge read); no ShareCard/Share model changes here.  |
| low      | Tooltip grammar, unused `hasFrontmatter`, dead `message.result` branch, `HomeDocRow` re-export, missing traversal tests, comment cache growth, raw reindex path. | Fixed in `2d1bfd1`; rows now show `No frontmatter` vs `No status`; cache capped; paths normalised; tests added.                                                                                                             |

## Round 2 re-review

Verdict: **CLEAR** — no blocking critical/high findings at `2d1bfd1`. Non-blocking notes addressed: docs site copy now says `No frontmatter` for zero-frontmatter rows; duplicate frontmatter parse and large-vault frontmatter caching remain known slice-1 limitations (direct parse per visible refresh).

## Tests run by reviewer and implementer

- Reviewer: `src/__tests__/features/home` + `FlowHomeApp.test.tsx` (18 suites, 144 tests) passed.
- Implementer: focused home/state/flow tests (22 suites, 188 tests), `homeStatusWrite` real-vault tests (disk write, conflict, double undo, traversal/non-md), Playwright `home-panel.spec.ts` (13), visual 12 snapshots, E2E `36-flow-home.spec.ts` journey (2 tests), E2E 42 walkthrough, `acceptance:verify` 237/238, `lint:all`; full gate on merged fresh develop recorded in the finish report.

## Residual risk

- Merge-time integration with the separate `home-share-flag` branch remains unmerged; preserve both as noted above.
