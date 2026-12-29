# Feature Specification: wordlike-restore-recovery

**Spec**: `242-wordlike-restore-recovery` (provisional number; renumber at finish if another lane took 242)
**Mockup**: `(manual)`
**Created**: 2026-12-29
**Status**: In validation (focused tests, lint:all and build green; full gate pending finish holder)
**Workflow**: spec-kit
**Open items**: full `npm run gate` and `npm run feature:finish` are left to the serial finish-token holder (lane C must not merge/finish).

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Decisions
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: close the two Word/Confluence-style gaps left by Flow Home share v0 (spec 237) without recreating Git: let people restore a past version of a note and undo their own latest share, and make every Save & share / Get latest failure resolve inside Flow or preserve their state with a plain-English "ask for help" message and zero terminal or Git instructions.
- **Scope**: "Restore this version" on each past version in the existing Properties History list (last 10 commits), restoring content as a new change the person then Save & shares (never history rewrite, never force); "Undo last share" on the Share card when the last share is the person's own latest change and no team changes or local edits are on top, otherwise a plain explanation plus the existing restore path; a safety snapshot before restore/undo so the action itself is undoable; a recovery card on the Share card for leftover unfinished team update (finish / put things back), failed local-change restore (retry / keep both / leave saved), protected shared copy, no shared copy yet, no team connection, detached workspace copy, expired team connection, rejected share, offline and unknown failures. Each failure has one plain sentence, what is safe, one recommended button and an escape hatch.
- **Assumptions / exclusions**: no drafts, branches UI, pull requests, review, publish, rendered diff editor, conflict resolver beyond the existing Keep mine / Keep theirs, auto-share/auto-sync or any new Git menu. Neutral example content only (Website Redesign, Q1 Roadmap, Team Handbook, Launch Checklist); no employer or billing examples. No merge, finish, publish or push to develop from this lane.
- **Confirmed paraphrase**: unattended overnight brief with Kamran's full approval within this scope; routine decisions are answered in **Decisions** below, no owner questions.

## Approaches considered

- **Option 1 — restore as a new working change, undo share as a reverting working change**: write the old content back into the working file (through the open editor buffer when open), keep a blob safety snapshot reachable by a ref so "Undo" is one click, and let the existing Save & share flow create the new commit. Undo last share reverts the latest share into the working tree only when the safety rules pass.
- **Option 2 — rewrite history or force-apply**: rejected; never rewrites history, never forces, violates the Save & share model and would recreate Git plumbing.
- **Option 3 — terminal/Git error copy**: rejected; every failure stays inside Flow with plain wording or a known recovery plan.
- **Chosen**: Option 1. Restore and undo always produce working-tree changes the person shares deliberately; safety snapshot refs make the action itself undoable; recovery plans are pure host models shown in the existing Share card, and recovery actions reuse the existing conflict flow, stash/pull-rebase helpers and lock.

## Problem

Flow Home v0 makes sharing a note feel like Word/Confluence, but read-only file history has no way to restore an old version, a wrong share cannot be undone from Flow, and failed shares surface raw technical errors that tell people to use a terminal. Product people should never need terminal or Git knowledge to recover.

## User scenarios

- As a product person, I open a note's Properties History, restore yesterday's version in at most three clicks, Save & share it, and History lists the restore as a new version on top.
- As a product person, when my own latest share is the newest thing and nobody else changed anything, I press "Undo last share" on the Share card and get a reverting change ready to Save & share; if team changes came after, Flow says plainly why not and offers "Restore a past version".
- As a product person, after a failed Save & share or Get latest, the Share card tells me in one plain sentence what happened, what is safe, gives one recommended button (finish the update, try putting changes back, try again) and an escape hatch (put things back, keep both/leave saved, ask for help, not now), with zero terminal or Git wording.
- As a product person, I can undo a restore with the safe snapshot.

## Requirements

- **FR-001**: The Properties History list offers "Restore this version" on each past version (existing last 10 commits view). Restoring writes that version's content as a new working change, updates an open editor buffer and saves it to disk, never rewrites history or forces, and records a safety snapshot first so the action can be undone; History after Save & share shows the restore as a new version.
- **FR-002**: The Share card offers "Undo last share". When the last shared change is the person's own latest change, with no team changes after it, no unshared edits and no conflicts, one tap produces a reverting working change (with a safety snapshot first) that the person then Save & shares; otherwise the card explains plainly why undo is unavailable and offers "Restore a past version" (existing History).
- **FR-003**: Save & share and Get latest failures and blocked states are classified on the host into plain recovery plans for: leftover unfinished team update, failed restore of local changes, protected shared copy, no shared copy yet (no upstream / no remote), detached workspace copy, expired team connection, rejected share, offline and unknown failure. Each plan has one plain sentence what happened, what is safe, one recommended button and one escape hatch; the Share card renders the plan and runs its actions inside Flow (including finish/abort of a leftover update and retry/keep both/leave-saved for local changes).
- **FR-004**: User-facing restore, undo and recovery copy contains no terminal instructions and no Git vocabulary; a copy-guard test proves it and the existing copy guards stay green.

## Clarifications

- None open. Routine choices were answered from the brief and recorded in **Decisions**.

## Decisions

- Restore/undo produce working-tree changes only; the existing Save & share flow creates the new version (matches "restores content as a new change user then Save & shares" and never rewrites history).
- Safety snapshot stores the pre-action file content as a Git blob reachable through a per-repo ref, so "Undo" works even after the file is saved and is not a visible commit or stash entry.
- "Undo last share" is safe only when: repository is healthy (not detached, conflict-free, online state unknown is fine), working tree has no unlisted changes, local and shared copy point at the same latest change (no unshared local changes, no team updates), and that latest change's author is the configured user. Unsafe states always explain why in one plain sentence and offer the existing History/restore path.
- Recovery state is kept per repo in memory (`gitShareState`) and re-derived on read when an unfinished team update is still present. Successful operations clear it.
- Failed local-change restore actions: "Try putting them back" retries the pop; "Keep both" keeps current files and the saved changes parked (stash retained) and clears the prompt; "Leave them saved" keeps the saved changes parked (stash retained) and clears the prompt. Both never discard either copy.
- Stash recovery uses the existing `git-sync-temp-stash` entry; no new stash names.
- "Undo last share" on unsafe state shows explanation in the Share card footer area and the existing History action is labelled "Restore a past version" there.
- Ask-for-help opens a plain notification pointing at the Flow log, no terminal or Git command text.
- Spec number 242 is provisional; renumber at finish if another lane collides.

## Acceptance criteria

- **AC-001** (FR-001): Real-git test restores yesterday's content from the last-10 history into the working tree, proves the safety snapshot restores the pre-restore content, then Save & share creates a new commit whose History entry is the restore (at most 3 UI clicks: Properties tab, "Restore this version", Save & share); inspector history view test asserts the button posts the restore request for the commit.
- **AC-002** (FR-002): Real-git tests prove the safe case produces a reverting working change without rewriting history and preserves a safety snapshot; unsafe cases (team changes on top, someone else's share, unshared edits) return a plain explanation and the model exposes the restore path; ShareCard UI test renders both states.
- **AC-003** (FR-003): Unit tests classify every listed failure/blocked state into its plain plan with one recommended and one escape action; real-git tests simulate leftover rebase abort/continue and failed local-change restore retry/leave-saved keeping both copies; ShareCard renders the recovery card and posts its actions.
- **AC-004** (FR-004): Copy-guard test scans every recovery plan label/text and restore/undo copy for terminal and Git vocabulary and fails on injected violations; existing copy guards and `lint:all` stay green.

## Out of scope

- Drafts/branches UI, pull requests, review, publish, park/resume product flow, milestones, rendered diff editor, conflict resolver beyond existing Keep mine / Keep theirs, auto-share/auto-sync, any new Git menu, merging/publishing from this lane.
- Changing Flow's legacy editor "Save to Git" command beyond removing terminal instructions from its user-facing error/warning copy.

## Testing

- Layer: Jest plus real-git temp repos for host git services; React Testing Library/jsdom for inspector history and Share card; copy-guard Jest test.
- Proof: `npm test -- src/__tests__/features/gitSync/gitRestoreService.realgit.test.ts src/__tests__/features/gitSync/gitRecovery.realgit.test.ts src/__tests__/features/gitSync/gitRecovery.test.ts src/__tests__/features/home/homeShareModel.test.ts src/__tests__/webview/home-panel/ShareCard.test.tsx src/__tests__/webview/ui/inspectorHistoryRestore.test.ts src/__tests__/architecture/recoveryCopyGuard.test.ts src/__tests__/architecture/copyGuards.test.ts`, plus `npm run lint:all` and focused build. Full `npm run gate` only if the machine is not thrashing.
- AC-001: gitRestoreService.realgit.test.ts, inspectorHistoryRestore.test.ts.
- AC-002: gitRestoreService.realgit.test.ts, homeShareModel.test.ts, ShareCard.test.tsx.
- AC-003: gitRecovery.test.ts, gitRecovery.realgit.test.ts, homeShareModel.test.ts, ShareCard.test.tsx.
- AC-004: recoveryCopyGuard.test.ts, copyGuards.test.ts.

## Files

| File | Role |
| --- | --- |
| `specs/242-wordlike-restore-recovery/*` | Spec, plan, tasks, checklist (provisional number) |
| `src/features/gitSync/gitRecovery.ts` | Pure recovery kinds, classifier and plain plans |
| `src/features/gitSync/gitShareState.ts` | Per-repo recovery + safety snapshot memory, detached parsing |
| `src/features/gitSync/gitRestoreService.ts` | Restore version, undo share, safety snapshot and undo |
| `src/features/gitSync/gitShareService.ts`, `gitSyncService.ts` | Recovery wiring, plain copy, stash failure capture |
| `src/features/home/homeShareModel.ts`, `homeShareActions.ts`, `homeShareCommands.ts`, `flowHome.ts` | Share model undo/recovery fields and host actions |
| `src/shared/payloads/homePayloads.ts`, `src/shared/messageTypes.ts` | Share recovery/undo payload types and restore message |
| `src/editor/handlers/gitHandlers.ts` | Handle restore version request |
| `src/webview/features/inspector/historyView.ts`, `inspectorStore.ts`, `inspectorFeature.ts`, `editor.ts`, `featureRegistry.ts` | Restore button and request wiring |
| `src/webview/home-panel/ShareCard.tsx`, `home-share.css`, `src/webview/shared/ui/inspector.css` | Undo/share recovery UI and restore row styling |
| `src/shared/restoreCopy.ts` | Shared plain restore/undo/help copy scanned by the copy guard |
| `src/__tests__/features/gitSync/gitRecovery.test.ts`, `gitRecovery.realgit.test.ts`, `gitRestoreService.realgit.test.ts` | Classifier/plan unit tests, real-git recovery and restore/undo tests |
| `src/__tests__/features/gitSync/gitShareState.test.ts`, `gitSyncService.realgit.test.ts` | Detached parse and plain legacy failure copy expectations |
| `src/__tests__/features/home/homeShareModel.test.ts`, `src/__tests__/webview/home-panel/ShareCard.test.tsx` | Recovery/undo model and Share card UI tests |
| `src/__tests__/webview/ui/inspectorHistoryRestore.test.ts`, `src/__tests__/editor/handlers/gitHandlers.restore.test.ts` | Restore button/request wiring and host handler tests |
| `src/__tests__/architecture/recoveryCopyGuard.test.ts` | Copy guard proving no terminal/Git instructions in restore, undo and recovery copy |
| `specs/181-visual-uplift/acceptance/visual-uplift.evidence.json`, `specs/237-flow-home-share-v0/acceptance/flow-home-share-v0.evidence.json`, `specs/238-walkthrough-rewrite/acceptance/walkthrough-rewrite.evidence.json` | Re-verified acceptance evidence after production-surface edits |
