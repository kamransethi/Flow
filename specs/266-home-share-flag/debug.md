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
- `npm run gate`: passed `build:debug`, `lint:all`, Jest, Playwright smoke, and E2E smoke. The dirty worktree prevented stamping; rerun after commit for the required exact-HEAD stamp.
