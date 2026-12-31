# Gate failure investigation

## Environment and observed failures

- macOS; Git 2.53.0; the test process supplies `safe.bareRepository=explicit` through `GIT_CONFIG_COUNT`.
- `npm run gate` passed `build:debug` and `lint:all`, then failed 12 Jest tests in five suites.

## Real bare-remote tests

The restore, recovery and share real-git suites failed when assertions ran Git with a bare remote as the current directory and no explicit git directory. Git correctly rejected implicit discovery under `safe.bareRepository=explicit`.

The test helpers now pass `--git-dir <remote>` only when the named remote is the working directory and no explicit git directory was supplied. This preserves the safety setting and names the exact temporary repository. The three suites pass with that setting still active.

## Sheet writes

The sheet writer suites failed on the macOS temporary directory alias: `os.tmpdir()` returned `/var/folders/...`, while `fs.realpathSync()` returned `/private/var/folders/...`. `sheetWrite.ts` computed a relative note path from the unresolved workspace root, then the shared writer canonicalized that root and rejected the resulting path as outside the workspace.

A symlinked-workspace regression test reproduced the failure. The writer now uses the existing canonicalizing `relativeTo` helper from `writeToolFs`; the path boundary remains enforced. The sheet writer and handler suites pass.

## Regression checks

- `npm test -- src/__tests__/core/graph/sheetWrite.test.ts src/__tests__/editor/handlers/sheetHandler.test.ts`
- `npm test -- src/__tests__/features/gitSync/gitRestoreService.realgit.test.ts src/__tests__/features/gitSync/gitRecovery.realgit.test.ts src/__tests__/features/gitSync/gitShareService.realgit.test.ts`
- `npm run gate` on final commit `d7049c68fbebf3cc020b11ba0d6e1ae460bf6326`: passed `build:debug`, `lint:all`, Jest, Playwright smoke, and E2E smoke; the exact HEAD was stamped.

## Screenshot capture during smoke tests

The Home E2E test wrote its evidence screenshot on every run. Its title bar includes an ephemeral test-workspace name, so the smoke gate changed the tracked PNG and prevented a clean-tree stamp even though the UI state was correct. Screenshot writing is now opt-in via `FLOW_CAPTURE_ACCEPTANCE`; ordinary E2E runs leave evidence untouched. The two Home E2E cases passed both without the variable and with explicit capture enabled.

## Branded artwork in the shared E2E fixture

The unwanted logo shown during testing was in `src/__tests__/e2e/fixtures/sample-image.png`, embedded by `src/__tests__/e2e/fixtures/sample.md`. The E2E launcher copies the shared fixture set into fresh workspaces, and `28-linked-file-health.spec.ts` relies on this image path to verify broken-link tracking. Replaced the branded artwork with a generated, neutral landscape at the same path and dimensions, preserving the fixture and its test coverage.

The linked-image health E2E passed after replacement. The `44-feature-tour-open-readme` E2E failed twice before opening its workspace: VS Code exited before Playwright could obtain the first window. This test failure occurs during launch, before fixture interaction.
