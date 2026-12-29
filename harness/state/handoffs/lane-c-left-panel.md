# 2026-12-29 — Lane C left-panel one-column MVP (spec 246)

Finished `specs/246-left-panel-one-panel` via the serial finish-token holder on APPSERV: merged fresh `origin/develop` `a848415ca19fa7a84949c7a11052298c840b2e2e`, resolved restore/undo ShareCard conflicts preserving both restore/recovery and the one-panel column, renumbered provisional 242 -> 246, passed flow-review and full gate, then local `feature:finish`. Push failed (no GitHub credential on APPSERV); origin/develop remains `a848415` until relayed. Nothing published; `flow.home.enabled` remains default false; `CREDENTIALS.env`/`*.env` never read.

## Commits (branch `lane-c/left-panel`, base `5c697c8`)

- `ccc56f8` feat(home): one-column left panel with share, attention, continue, this note, create, health and states (spec 242 slices 1-2)
- `95b47d3` chore(home): decouple flags, lazy setup, ADR/docs, visual evidence and spec 242 (slice 3)
- `ea9340a` fix(home): review findings — section focus race, offline badge/attention, hidden badge read, shared limits
- `c5e98d3` docs(handoff): lane-c left-panel-one-panel
- `c5d3730` Merge remote-tracking branch `origin/develop` into `lane-c/left-panel` (only acceptance evidence JSON/PNG conflicts: 215/237/238; re-verified)
- `22ff7d2` docs(spec): renumber left-panel spec from provisional 242 to 246
- `cc173f6` docs(acceptance): refresh evidence after merging origin/develop and left-panel renumber
- `24179ad` docs(231): point Flow Home references to current left-panel files
- `064737b` fix(home): address finish review findings and refresh 237 acceptance screenshots
- `80d448d` docs(246): mark left-panel one-panel implemented
- `f6a9405` chore(state): record the cost of lane-c/left-panel (local develop after fast-forward finish)

## Finish record

1. Conflict resolution: `ShareCard.tsx`, `homeShareModel.ts`, `homePayloads.ts`, `flowHome.ts` auto-merged keeping both restore/undo/recovery (origin restore244) and the one-panel column (branch); focused home/restore/ShareCard Jest 26 suites / 222 tests green, later 27 suites / 226 tests after review test additions.
2. Renumber: `specs/242-left-panel-one-panel` -> `specs/246-left-panel-one-panel`; all left-panel `spec 242`/path references updated (ADR 0017, ARCHITECTURE, comments/tests, handoff); installer242/restore244/page245 history untouched; `rg` for `242-left-panel` empty; `lint:specs` OK (64 specs).
3. Flow-review: fresh bounded subagent (`ses_d3f089664ffedC6c96131CD21P`) CLEAR, no blocking findings; Medium (stale 237 screenshots/wording) fixed by regenerating all 12 screenshots and re-running acceptance verify; Low docs references and new-note/template tests fixed; Low hidden-focus race and E2E `36-flow-home` assertion deferred with rationale in `specs/246-left-panel-one-panel/review.md`.
4. Full gate on `80d448d`: build:debug 4.5s, lint:all 31.9s, test 53.9s, test:playwright:smoke 169.3s, test:e2e:smoke 205.2s, test:visual 20.5s — all passed, HEAD stamped. (First gate run tripped a 10s `ofkDiagrams.test.ts` timeout that passed in isolation in 1.5s; full gate rerun green.)
5. `npm run feature:finish -- --spec specs/246-left-panel-one-panel`: fast-forward merged into local `develop`, recorded cost row in `specs/246-left-panel-one-panel/cost.md`, removed worktree + local branch; push failed with missing credential, local commits kept.
6. Local `develop` verified clean at finish `f6a9405` (11 ahead / 0 behind `origin/develop` `a848415`), only main worktree registered; remote-tracking `origin/lane-c/left-panel` remains on origin. Recovery when credentialed: `git push origin develop`.

## Residuals

- `origin/develop` not updated (no credential on APPSERV; 11 local commits ahead before this handoff commit).
- Flow-review low findings deferred: hidden `pendingFocus` lifecycle edge in `flowHomeView.ts`; `36-flow-home.spec.ts` Open note assertion not observed (spec not `@smoke`).
- Full Playwright/E2E (`gate:release`) not run; only gate smoke tiers + visual.
