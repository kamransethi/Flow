# Lane C — left-panel-one-panel (Spec 246, provisional number)

Branch `lane-c/left-panel` from `origin/develop` 5c697c8. No merge, no feature:finish, no publish. The spec folder `specs/246-left-panel-one-panel/` is provisional; renumber at finish if another lane collides.

## Commits

- `ccc56f8` — feat(home): one-column left panel with share, attention, continue, this note, create, health and states (slices 1-2)
- `95b47d3` — chore(home): decouple flags, lazy setup, ADR/docs, visual evidence and Spec 246 (slice 3)
- `ea9340a` — fix(home): review findings — section focus race, offline badge/attention, hidden badge read, shared limits
- Final handoff commit: see branch HEAD after this file (`git log -1`).

## What landed

- One scrolling Flow Home column, no tabs, fixed order: header (Flow, New note icon, overflow Skills library / Get started / Settings / Show log), Share strip + Share card (237 reused as-is), Needs attention (max 3 + View all; share decision/offline, index error, setup blocker, broken/ambiguous open-note items; orphans/placeholders excluded), first-run Get started above Continue, Continue max 5, This note (open workspace note only; 5+more each, graph actions, no mini graph/words/tags), Create (New note, From template… quick-pick max two templates), collapsed Workspace health (totals, index rows, Quick scan, Rebuild).
- Designed states: panel lines for no folder, restricted, empty folder, note outside workspace, index error, indexing; Share card owns no Git/no remote/no upstream/offline calm copy.
- Badge is interrupt-only: share decision, failed share/offline (even with pending changes), index error. Hidden refresh uses lightweight async `readHomeBadge()` and never builds a snapshot.
- Migration: `flowHome.tab` → `flowHome.section` once (cleared); legacy `flow.view.*.focus` aliases and `flow.home.open` legacy tab names map to sections; initial section applied on first paint and `homeFocusSection` handled in `FlowHomeApp` (provider flushes pending focus after the next snapshot).
- Flags: `flow.home.enabled` gates only the panel; Skills Library palette commands are ungated (no own flag exists); settings schema regenerated.
- Lazy: watchers/listeners/poll created on first view resolve; `retainContextWhenHidden` stays false; test proves no listeners/poll before resolve.
- Deleted demoted panel code: SkillsTab, SetupTab, MiniGraph, NoteTab, WorkspaceTab, AttentionGroup, HomeFooter, SetupSections, miniGraphLayout, homeSkillsModel, homeLinkActions and their old tests.
- ADR 0017 Flow Home section, docs site Flow Home page, ARCHITECTURE/RECIPES/ABSTRACTIONS updated. Evidence screenshots at `specs/246-left-panel-one-panel/evidence/` (light/dark 240/320/480); visual baselines replaced with `home-left-*`.

## Tests run + results

- `npm run lint:all` — green (typecheck, eslint, css, arch, cycles, contracts, commands, docs, specs, acceptance, evals, untracked, encoding, ratchet, dead-code).
- Focused Jest (home features/webview/state/architecture/skillsHomeCommands; 19 suites) — 185 passed.
- Full `npm test -- --runInBand` — 857/862 suites passed; 5 pre-existing env/unrelated failures: `cli/mcp.test.ts` (`/var` vs `/private/var` temp paths), `cli/cli.test.ts`, `editor/handlers/sheetHandler.test.ts` and `core/graph/sheetWrite.test.ts` (spec 231 sheet git write fixtures), plus `features/skillsHomeCommands.test.ts` (fixed here after the run by keeping `OPEN_SKILLS_LIBRARY_COMMAND` separate from `SKILLS_COMMANDS`; re-run of that suite green).
- Playwright harness `home-panel.spec.ts` — 7 passed (includes focus → Workspace health and keyboard pass).
- Playwright visual `home-panel.visual.spec.ts` — 6 passed against new macOS baselines.
- E2E `42-get-started-walkthrough` (through acceptance verify 238) — 1 passed. E2E `36-flow-home` was updated for the one-column panel/interrupt badge/alias focus but not run.
- Acceptance verify refreshed for 208, 215, 237, 238; `lint:acceptance` green (16 checklists/63 items).
- Full `npm run gate` NOT run (overnight time; machine not thrashed by full E2E smoke/visual).
- Flow-review: bounded fresh subagent review recorded in `specs/246-left-panel-one-panel/review.md`; High/Medium findings fixed in `ea9340a` (focus race, offline-with-work, hidden badge, tests).

## Residuals / risks

- Full gate (build + Playwright smoke/full, E2E smoke, visual on this machine) still required by finish-token holder. Pre-existing full-Jest failures in cli/mcp/sheet are unrelated; confirm on develop.
- `36-flow-home.spec.ts` updated but not executed; run in gate E2E smoke.
- Provider `pendingFocus` flush ordering is covered indirectly via webview message tests + real Playwright focus message, not a dedicated provider ordering test.
- `flow.home.enabled` still defaults off; no publish/release performed. `CREDENTIALS.env`/`*.env` never read; neutral examples only.
- Acceptance evidence for 237 was re-verified after moving Share into the column; old 237 acceptance screenshots still show the previous layout (Spec 246 evidence has the new light/dark screenshots).

## Exact next step for finish-token holder

1. In this worktree ensure `git status` clean and `HEAD` is the pushed handoff commit.
2. Run `npm run gate` (full required levels; note the pre-existing cli/sheet failures if full Jest runs; confirm against develop or re-run them). If any gate failure is ours, fix and push.
3. Run `npm run feature:finish` from this worktree (merges into `develop`, records cost, pushes `develop`, removes worktree/branch). If spec number 242 collided with another lane, renumber `specs/246-left-panel-one-panel/` + references before finish.
4. Leave the worktree (`cd` back to main checkout). No PR/publish unless separately approved.
