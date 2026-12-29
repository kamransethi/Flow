# Review — Spec 246 left-panel-one-panel

- **Scope**: branch `lane-c/left-panel` against base `5c697c8` (commit `ccc56f8` slice 1-2, `95b47d3` slice 3 plus follow-up review fixes).
- **Reviewer**: one bounded fresh general subagent (`ses_d3f9f16bdffeBIG44gKsSjlZC0`), read-only, no nested agents; inspected the diff under `src/features/home`, `src/webview/home-panel`, `src/shared/payloads/homePayloads.ts`, `src/shared/flowHomeState.ts`, `src/services/flowHomeState.ts`, `src/shared/skillCommands.ts`, `package.json`, `src/config/settingsRegistry.ts`, ADR 0017 and harness docs.
- **Focused evidence before review**: typecheck; Jest home models/webview/state/architecture/profile tests; Playwright `home-panel.spec.ts` 6 passed; visual snapshots; `lint:all` green.

## Findings and resolutions

| Severity | Finding | Resolution |
| --- | --- | --- |
| High | `FLOW_HOME_INIT.section` not read by the webview, so first-resolve legacy section focus did not scroll. | Added the initial-section effect in `LeftPanel.tsx` (skips the top `share` default); covered by `FlowHomeApp.test.tsx`. |
| High | `HOME_FOCUS_SECTION` posted before the webview listener mounted or while hidden (`retainContextWhenHidden: false`) could be lost; `36-flow-home.spec.ts` visibility check could not catch it. | Moved focus handling into `FlowHomeApp` (mounted before snapshot), added provider `pendingFocus` flushed after the next snapshot flush, and added a Playwright focus test that opens Workspace health; E2E alias check kept. |
| Medium | Offline with pending local changes resolved to `changes`/`both`, so failed share never badged or appeared in attention. | Added `HomeShareModel.offline`, `computeHomeBadgeFlags`, and attention/badge checks on `share.offline`; test covers offline with files. |
| Medium | Hidden badge reused stale/absent `lastSnapshot` share and had no provider test. | Added async `readHomeBadge()` (lightweight git share info + graph status) and `flowHomeViewProvider.test.ts` for hidden badge set/clear without building a snapshot. |
| Medium | No test sent `HOME_FOCUS_SECTION` or asserted initial focus. | Added jsdom and Playwright focus tests (above). |
| Low | State precedence in code differed from spec D5. | Recorded actual precedence (noFolder → restricted → emptyFolder → outside → indexError → indexing) in spec Decisions. |
| Low | Unused host constants drifted from UI limits. | Shared `HOME_ATTENTION_LIMIT` / `HOME_COMPACT_LIMIT` in `homePayloads.ts` used by both. |
| Low | Template QuickPick resolved by title only. | Picks carry `templatePath` and use it directly. |
| Low | `ABSTRACTIONS.md` named deleted `homeSkillsModel`. | Updated to `homeNoteModel`/share/left-panel builder list. |
| Low | New evidence/visual baselines untracked, stray tmp log. | Committed in slice 3; stray log removed. |

## Residual risk

- Provider `pendingFocus` flush ordering is covered indirectly (webview focus tests + real Playwright message) but not by a dedicated provider message-order test.
- Full `npm run gate` (Playwright full, E2E smoke, visual) was not run overnight; focused Jest, Playwright home-panel (7), visual baselines (6) and CSS/contract/arch lint pass. Full Jest had 10 pre-existing failures in cli/mcp/sheet suites unrelated to this change (`/var` vs `/private/var` temp paths and sheet write git fixtures); finish-token holder should run the gate.

## Finish integration review (2026-12-29)

- **Scope**: merge of `origin/develop` `a848415ca19fa7a84949c7a11052298c840b2e2e`, spec renumber 242 -> 246, acceptance refresh and finish fixes on branch `lane-c/left-panel` (reviewed head `cc173f6`; fixes below follow it).
- **Reviewer**: one bounded fresh general subagent (`ses_d3f089664ffedC6c96131CD21P`), read-only, no nested agents; reviewed `git diff a848415..HEAD` (confirmed clean: restore/undo/recovery preserved alongside the one-panel column, flag default false, no deleted-module imports, evidence hashes current, no shared/harness trust issue).
- **Focused evidence before gate**: Jest home/webview/gitSync/restore suites 27 suites / 226 tests passed; Playwright `home-panel.spec.ts` 7 passed; acceptance verify for 215/237/238 passed.

| Severity | Finding | Resolution |
| --- | --- | --- |
| Medium | 237 acceptance rows still said Note tab/Workspace tab and the 12 PNGs under `specs/237-flow-home-share-v0/acceptance/` still showed the old four-tab layout. | Regenerated all 12 320x720 screenshots from the one-panel harness fixtures, updated checklist wording/required items to the one column, and re-ran `acceptance:verify` (12 rows verified). |
| Low | `src/__tests__/e2e/36-flow-home.spec.ts:117` polled `existsSync(NOTE)` for an already-open note; the spec is unrun. | Deferred: spec is not `@smoke`, changing the assertion needs a real VS Code focus/lifecycle check; action registration and panel focus are covered by Playwright/Jest. |
| Low | `src/features/home/flowHomeView.ts:250` could clear `pendingFocus` while hidden with `snapshotSent` still true. | Deferred: failed posts already restore `pendingFocus`; a lifecycle fix needs visibility/reset ordering tests beyond the finish scope. |
| Low | Deleted old tab component paths remained in docs behind suppressions (`specs/182-visual-uplift-phase-2/acceptance/visual-uplift-phase-2.md`, `specs/238-walkthrough-rewrite/spec.md`). | Updated both to current `src/webview/home-panel/LeftPanel.tsx`; `lint:docs` passes (404 files). |
| Low | New-note/template commands and `readTemplateNotes` max-two filter lacked direct tests. | Added `flowHome.test.ts` cases for unique `Untitled N` creation, template content, missing folder/template warnings and write errors, plus `homeSourcesTemplates.test.ts` for sorted max-two templates; focused Jest 27 suites / 226 tests pass. |

## Finish gate and residuals

- Full `npm run gate` after fixes: see finish report; first run tripped a single 10s timeout in `ofkDiagrams.test.ts` (passed in isolation in 1.5s) and was rerun fully.
- Residuals: low findings above deferred with rationale; E2E `36-flow-home` not run by the gate smoke tier.
