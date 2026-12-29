# Implementation Plan: wordlike-restore-recovery

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-29

## Approach

- Reuse the existing Properties History list (last 10 commits via the vscode.git API in `gitHandlers`), the existing `runGit` helpers, the existing conflict flow (`resolveRebaseConflicts`, Keep mine/theirs) and the spec 237 Share card action registry.
- Add pure `gitRecovery.ts` (classifier + plain plan + copy constants) and host `gitRestoreService.ts` (restore version, undo last share, safety snapshot/undo). Extend `gitShareState` with per-repo recovery and snapshot memory plus detached-HEAD parsing.
- Surface recovery and undo in the existing home snapshot (`homeShareModel`), Share card (`ShareCard.tsx`) and host actions (`homeShareActions`), and add a restore button in `historyView.ts` wired through the existing inspector callbacks and typed message contract (`RESTORE_FILE_VERSION`).
- Host operations stay small and synchronous with existing locks; failures map to recovery plans instead of raw Git/terminal text.

## Architecture and contracts

- New webview→host message `MessageType.RESTORE_FILE_VERSION` with `{ commitHash: string }` in `src/shared/messageTypes.ts` and a handler in `gitHandlers.ts` (dispatch-only, posts plain result / notification through notifications helper). No new host→webview message needed beyond existing notifications.
- `HomeShareModel` gains optional `recovery` and `undoLastShare` plain JSON fields in `homePayloads.ts`; action ids stay host-registry ids.
- Per-repo state in `gitShareState.ts` (recovery plan, saved stash flag, safety snapshot blob) is in-memory; files/refs in the repo keep snapshots and stashes durable (`refs/flow/safety/<key>`).
- No new dependency, no storage schema change, no ADR needed beyond recorded decisions in the spec.

## Files and layers

- Host pure: `src/features/gitSync/gitRecovery.ts`, `gitShareState.ts`.
- Host git services: `gitRestoreService.ts`, `gitShareService.ts`, `gitSyncService.ts`.
- Host home wiring: `homeShareModel.ts`, `homeShareActions.ts`, `homeShareCommands.ts`, `flowHome.ts`, `src/editor/handlers/gitHandlers.ts`.
- Shared contracts: `src/shared/payloads/homePayloads.ts`, `src/shared/messageTypes.ts`.
- Webview: `historyView.ts`, `inspectorStore.ts`, `inspectorFeature.ts`, `inspectorShell.ts`, `editor.ts`, `featureRegistry.ts`, `ShareCard.tsx`, `home-panel.css`, `inspector.css`.
- Tests: real-git Jest for restore/recovery, pure Jest for classifier/model, jsdom for history restore/ShareCard, architecture copy guard.

## Risks and out of scope

- Real-git tests rely on a local bare remote and temp repos (existing pattern in `gitShareService.realgit.test.ts`); network-dependent paths (credentials, remote policy) are simulated through error messages / local hooks, not real hosts.
- Restore writes disk + open editor buffer; if the open buffer has unsaved edits they are part of the safety snapshot and can be undone immediately.
- Out of scope: drafts/branches UI, PR/review/publish, rendered diff editor, richer conflict resolver, auto-share, any new menu; no merge or publish from this lane.
- Full gate may be skipped if the machine is busy; focused tests + lint + debug build are required and stated in the handoff.
