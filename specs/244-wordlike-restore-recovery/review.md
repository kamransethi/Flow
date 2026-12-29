# Review — spec 244 wordlike-restore-recovery

- **Scope**: branch `lane-c/restore-undo` merged with `origin/develop`; reviewed diff `ec3cf3600b707b84bed0c0a523c5cac50268c6b7..31a3c13568010b408c0865782ac0a4721a9121de` (41 changed files under `src/shared/`, `src/features/gitSync/`, `src/features/home/`, `src/editor/handlers/gitHandlers.ts`, `src/webview/`, tests and spec 244 artifacts); fix re-review `31a3c13..8afb55df8eec2a6a2a420debf672201ff2bf1fef`.
- **Reviewer**: one bounded fresh general subagent (session `ses_d3f39dfc9ffe02N7opLgFBwX3B`), read-only, no nested agents; inspected the diff plus connected callers/services (`gitShareService`, `gitSyncService`, `gitRecovery*`, `gitShareState`, `homeShareModel/Actions/Commands`, `flowHome`, `gitHandlers`, `restoreCopy`, `messageTypes`/`homePayloads`, `historyView`, `ShareCard`, and tests).
- **Focused evidence before review**: Jest 8 suites / 77 tests passed (`gitRestoreService.realgit`, `gitRecovery.realgit`, `gitRecovery`, `homeShareModel`, `ShareCard`, `inspectorHistoryRestore`, `recoveryCopyGuard`, `copyGuards`); `npm run lint:all` green.

## Initial findings and resolutions

| Severity | Location | Finding | Resolution |
| --- | --- | --- | --- |
| High | `src/features/gitSync/gitRestoreService.ts:207-212` | Missing snapshot blob caught and turned into empty content, overwriting the note; swallowed `update-ref` failure could leave blob pruned. | Fixed (`8afb55d`): `recordSafetySnapshot` throws when `update-ref` fails before any file write; `undoLastRestore` reads all blobs first and refuses with `restoreFailed` without touching files when any is missing. Test covers missing blob. |
| High | `src/features/gitSync/gitRestoreService.ts:97-99` (and `:158-159`) | Safety snapshot read disk only, ignoring unsaved editor buffer; dirty buffer could be overwritten. | Fixed (`8afb55d`): snapshot captures open-document text (`currentFileContent`) and `isDirty` documents count as pending local work, disabling Undo last share (`gitShareService.ts:170-178`). Realgit test proves unsaved buffer round-trips through restore/undo. |
| High | `src/features/gitSync/gitRestoreService.ts:275-285` | Root commit produced no changed paths, so undo-last-share snapshot was empty and deleted the file irreversibly. | Fixed (`8afb55d`): `diff-tree --root` lists root-commit paths; snapshot tracks `existed` and undo removes files that did not exist before. Test covers first-share undo and undo-of-undo. |
| Medium | `src/features/gitSync/gitRestoreService.ts:53-70` | Failed `applyEdit` was swallowed before `document.save()`, writing a stale buffer over restored disk content. | Fixed (`8afb55d`): buffer edit runs before disk write and failure propagates without saving; test proves disk and result unchanged on edit failure. |
| Medium | `src/editor/handlers/gitHandlers.ts:165-170` / `gitRestoreService.ts:149` | `commitHash` passed unvalidated into `git show`, allowing option-like arguments. | Fixed (`8afb55d`): hex `^[0-9a-f]{7,40}$` validation at handler boundary and service; option-like input rejected before service call with test. |
| Low | `src/features/gitSync/gitRestoreService.ts:103-109` (and `:205-213`) | Safety refs accumulate; undo toast can overwrite post-restore edits; absent-file undo wrote empty file; undo-share leaves buffers stale. | Partially fixed (`8afb55d`): absent-file undo removes the file; remaining ref-pruning, stale-buffer-after-undo-share and post-restore-edit guard deferred (lower risk, no history rewrite). |
| Low | `src/features/gitSync/gitRecoveryService.ts:63-83` | `retry` on detached/no-upstream/no-remote calls save-and-share with empty file list; `homeShareActions` cast action string unchecked. | Action whitelist fixed (`8afb55d`, `GIT_RECOVERY_ACTIONS` in `gitRecovery.ts` / `homeShareActions.ts`); empty-list retry path deferred. |
| Low | Tests / `recoveryCopyGuard.test.ts` | No tests for missing blob, root commit, dirty buffer, `applyEdit` failure, invalid hash; copy guard scans constants only. | Added realgit and handler tests for all four data-safety paths and invalid hash; inline recovery-service copy scan deferred. |

## Re-review

Re-review of `31a3c13..8afb55d` returned **CLEAR**: all High/Medium findings resolved with no new blocking issue; remaining Low items were accepted as reasonable deferrals (safety-ref pruning, undo-share stale buffers, empty-list retry on blocked states, constants-only copy guard).

## Tests run and residual risk

- Focused Jest after fixes: 3 suites / 37 tests passed (`gitRestoreService.realgit`, `gitHandlers.restore`, `gitRecovery`); full gate and later suites recorded by the finish run.
- `npm run lint:all` green after fixes.
- Residual risk: low deferred items above; snapshot refs under `refs/flow/safety/*` are not pruned automatically.
