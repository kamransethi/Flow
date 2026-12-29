# Feature Specification: flow-home-share-v0

**Mockup**: `(manual)`
**Spec**: `237-flow-home-share-v0`
**Created**: 2026-12-29
**Status**: Implemented (2026-12-28)
**Workflow**: mockup-frames

## Sections

- Understanding
- Problem
- Frame requirements
- Decisions
- Behaviour
- Design
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: approved Flow Home v0 panel (Kamran, 2026-12-28 18:45 EST): a one-line Share status strip under the Flow Home header on every tab, a Share card at the top of the Workspace tab, reordered Workspace sections with a collapsed Workspace health section, and a Workspace tab badge equal to changes to share plus team updates waiting.
- **Scope**: five strip states plus calm no-repo / no-remote / no-upstream / offline card states; listed changed files with new/edited/deleted markers opening the existing diff view; Get latest (pull-rebase, arrivals list); Save & share (stage listed files together, auto-generated editable message in the existing dialog, reuse stash / pull-rebase / conflict modal / push, stranded-local retry and per-repo lock); host-computed Share state in the home snapshot; no Git vocabulary on the surface; neutral example content only (Website Redesign, Q1 Roadmap, Team Handbook, Launch Checklist).
- **Exclusions**: nothing beyond v0 — no drafts/branches UI, PRs, rendered diffs, undo/restore, tab redesign, publish or release.
- **Confirmed paraphrase**: build exactly the approved simple Share card v0; reuse existing git sync, history/diff and dialog machinery; answer routine harness cards within scope and stop for owner decisions, spending/model switch or destructive actions.

## Problem

Flow Home's Workspace tab puts plumbing (graph stats, Index) above the jobs people came for, and gives no at-a-glance answer to whether their work is shared or the team has updates. People should see that state in one plain-English line on every tab and act on it from one Share card at the top of Workspace.

## Frame requirements

### status-up-to-date-light

- [ ] Status strip under the Flow header, visible on the Note tab, one line: "Up to date".
- [ ] Status strip sits above the tabs.
- [ ] Note tab is selected and unchanged.

### status-up-to-date-dark

- [ ] Status strip under the Flow header, visible on the Note tab, one line: "Up to date".
- [ ] Dark theme renders the strip with readable contrast.

### status-changes-light

- [ ] Status strip one line: "3 changes not shared".
- [ ] Dark/light theme tokens apply with no Git vocabulary.

### status-changes-dark

- [ ] Status strip one line: "3 changes not shared" in dark theme.

### status-updates-light

- [ ] Status strip one line: "2 team updates waiting".

### status-updates-dark

- [ ] Status strip one line: "2 team updates waiting" in dark theme.

### status-both-light

- [ ] Status strip one line: "3 to share + 2 updates waiting".

### status-both-dark

- [ ] Status strip one line: "3 to share + 2 updates waiting" in dark theme.

### status-decision-light

- [ ] Status strip one line: "Needs your decision".

### status-decision-dark

- [ ] Status strip one line: "Needs your decision" in dark theme.

### share-card-light

- [ ] Share card at the top of the Workspace tab.
- [ ] Workspace name "Main workspace" in plain English.
- [ ] Changed files list with New, Edited, Deleted markers.
- [ ] Buttons "Get latest" and "Save & share 3" with per-state disabled states.
- [ ] Footer "Last shared by Alex · 2h ago · History".
- [ ] Needs attention, Recent, Create follow below; Workspace health is closed at the bottom.
- [ ] Light theme.

### share-card-dark

- [ ] Share card, file markers, buttons and footer remain readable in dark theme.

## Decisions

- Share state is computed on the host (`readGitShareInfo` + pure `buildShareModel`), included in `HomeSnapshot.share`, and rendered by `ShareStrip`/`ShareCard`; the webview only posts action ids (plus the dialog's edited message on Save & share).
- Status strip states: Up to date / N changes not shared / N team updates waiting / N to share + M updates waiting / Needs your decision; edge states no-repo, no-remote, no-upstream and offline use calm plain-English card copy and disable sharing.
- Changes to share = listed changed files + unpushed local changes; team updates waiting = commits behind the shared copy; Workspace tab badge = changes + updates.
- Background check runs on panel open (`HOME_READY`) and after each share operation; no polling loop.
- Save & share reuses `runGitSync` helpers with the listed changed files staged together, one editable auto-generated message in the existing dialog, and the existing stash/pull-rebase/conflict/push flow plus stranded-local retry and per-repo lock.
- Get latest reuses the same stash/pull-rebase/conflict handling without committing and records arrivals (file, author) until the next state change.
- Clicking a changed markdown file opens the Flow editor Properties tab and the existing working diff overlay; other files open directly. History opens the existing Properties History view.
- Conflict state shows Needs your decision and a Resolve action that continues the existing conflict flow.

## Behaviour

| Trigger | Result |
| --- | --- |
| Panel opens | Snapshot posted; background team check runs once, then the strip/card refresh. |
| Strip clicked | Switches to the Workspace tab. |
| Changed file clicked | Opens the existing diff view (markdown) or the file itself. |
| Get latest clicked | Pulls team updates only; arrivals list files and authors until next state change. |
| Save & share clicked | Existing dialog opens with an auto-generated message from file titles; confirming shares the listed files together. |
| History clicked | Opens the existing History view. |
| Conflict present | Strip says Needs your decision; buttons disabled; Resolve continues the existing conflict flow. |

## Design

Reuses shared Flow tokens/components (`Button`, `ToneDot`, `HomeSection`, existing `openGitSyncDialog` with new optional labels/default) and flat `home-*` classes in `home-panel.css`. Adds no shared token or component beyond the existing dialog options.

## Out of scope

- Drafts/branches, ask-for-review/PRs, publish, park/resume, milestones, rendered diffs, undo/restore, setup/clone flows, tab redesign, polling.

## Testing

- Jest: `src/__tests__/features/home/homeShareModel.test.ts`, `src/__tests__/features/home/homeSnapshot.test.ts`, `src/__tests__/features/home/flowHomeView.test.ts`, `src/__tests__/features/gitSync/gitShareState.test.ts`, `src/__tests__/features/gitSync/gitShareService.realgit.test.ts`, `src/__tests__/webview/home-panel/ShareCard.test.tsx`, `src/__tests__/webview/home-panel/FlowHomeApp.test.tsx`.
- Playwright: `src/__tests__/playwright/home-panel.spec.ts`; fresh rendered screenshots under `specs/237-flow-home-share-v0/acceptance/flow-home-share-v0/` verified with `npm run acceptance:verify -- specs/237-flow-home-share-v0/acceptance/flow-home-share-v0.md`.
- Full `npm run gate` through the FIFO queue, flow-review for shared/core/shared payloads, merge/push via `npm run feature:finish`; copy guard (`copyGuards.test.ts`) stays green.

## Files

| File | Role |
| --- | --- |
| `src/shared/payloads/homePayloads.ts` | Share model types and optional commit message on the action payload |
| `src/features/gitSync/gitShareState.ts`, `gitSyncService.ts` | Share status parsing, fetch, get latest, save & share, conflict continuation |
| `src/features/home/homeShareModel.ts`, `homeShareCommands.ts`, `homeShareActions.ts` | Pure Share model + host actions |
| `src/features/home/homeSnapshot.ts`, `homeSources.ts`, `flowHomeView.ts`, `flowHome.ts` | Snapshot wiring, background check, internal commands |
| `src/webview/home-panel/ShareCard.tsx`, `FlowHomeApp.tsx`, `WorkspaceTab.tsx`, `home-panel.css` | Strip, Share card, Workspace reorder and health |
| `src/webview/core/gitSyncDialog.ts` | Optional labels/default message for Save & share |
| `src/webview/features/openPropertiesTab.ts`, `src/core/activeWebview.ts`, `src/editor/handlers/editSaveHandler.ts`, `src/shared/messageTypes.ts` | Open Properties + working diff for a changed file |
| `specs/237-flow-home-share-v0/*` | Spec, acceptance checklist, evidence and screenshots |
