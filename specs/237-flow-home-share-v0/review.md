# Review — spec 237 flow-home-share-v0

- **Scope**: branch `flow-home-share-v0` against base `0739cbc` (staged
  working tree diff; 52 changed files at first review, `gitShareService.ts`
  split completed during review and re-reviewed).
- **Reviewer**: one bounded fresh general subagent
  (`ses_d40973707ffeDx5kTJNo8bofjc`), read-only, no nested agents; inspected
  the Share git service/state, Home model/actions/snapshot/controller, webview
  strip/card/Workspace/CSS/dialog, Properties working-diff path, shared
  payload/message types, tests, and acceptance evidence.
- **Focused evidence before review**: typecheck; Jest home + gitSync +
  home-panel (254 passed), parser/model tests, realgit share tests; Playwright
  `home-panel.spec.ts` 7 passed; acceptance verify 12 rows; copy guard,
  bundle budgets, flowHomeContributions, webviewSurfaceChrome; lint:css,
  lint:arch, lint:message-contracts; then full Jest 869 suites / 9535 tests.

## Findings and resolutions

| Severity                 | Finding                                                                                                                                                    | Resolution                                                                                                                                                                                                                           |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| High                     | Open-document save compared raw `fsPath` equality, so Windows casing/slash differences skipped `doc.save()` and Save & share committed stale disk content. | Fixed: `sharePathKey` normalises slashes and case-folds on win32; `openDocumentsInRepo` and the docs filter share it, and resolved paths use the open document's `fsPath`. Realgit test covers forward-slash input and saved buffer. |
| Medium                   | `tryCommit` ran bare `git commit -m`, committing unrelated pre-staged files with the Share message.                                                        | Fixed: `tryCommit` accepts paths and Share passes `relPaths` (`git commit -m msg -- <paths>`); editor path unchanged. Realgit test proves pre-staged unrelated file is excluded and preserved.                                       |
| Medium                   | Raw Git/cancel/terminal copy could surface from share error paths and stash-pop warning; non-rebase conflicts dead-ended Resolve.                          | Fixed: `shareCalmError` always returns calm copy (raw goes to the log), `CALM_RESTORE_WARNING` overrides the stash-pop warning for Share, Resolve opens the first conflicted file when no rebase is active.                          |
| Low/Medium               | Arrivals were cleared before an operation succeeded, losing "Just arrived" on failure.                                                                     | Fixed: arrivals clear only after successful Save & share / Resolve; Get latest overwrites only after successful pull.                                                                                                                |
| Low                      | Commit message was appended to any snapshot action's arguments.                                                                                            | Fixed: `runHomeCommand` appends it only for `flow.home.share.save`.                                                                                                                                                                  |
| Low                      | Tests lacked open-doc save, pre-staged exclusion, conflict continuation, offline fetch.                                                                    | Added realgit tests; 12 share realgit tests pass.                                                                                                                                                                                    |
| Low (re-review residual) | Shared helpers still reported `"Git: …"` progress to the status bar during Share runs.                                                                     | Fixed after re-review: those shared progress lines now use plain English ("Checking remote changes…", "Resolving conflict in …", "Restoring local changes…").                                                                        |

## Residual risk

- `shareCalmError` mapping is covered indirectly through calm model copy and
  realgit operation tests, not a dedicated unit test of every branch.
- Symlink/realpath differences between the workspace path and VS Code's
  `fsPath` remain a theoretical open-document save edge on macOS.
- Existing Home snapshot refresh reads local git status through `execFile`
  each refresh; no polling loop was added, and the background fetch runs only
  on panel open and after share operations.
- Linux visual baselines are not committed (macOS-only baseline policy);
  Windows Chromium harness screenshots cover the rendered production bundle.
