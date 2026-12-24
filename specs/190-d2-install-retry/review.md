# Review: d2-install-retry

## Scope and base

- Base SHA: `afd322c` (`develop`); reviewed the working tree diff in this
  worktree.
- Changed files: `src/services/diagramToolInstaller.ts`, <!-- lint-docs-ignore -->
  `src/shared/cliDiagramTypes.ts`, `src/shared/cliDiagramInstallProgress.ts`, <!-- lint-docs-ignore -->
  `src/__tests__/services/diagramToolInstaller.test.ts`, <!-- lint-docs-ignore -->
  `src/__tests__/services/diagramToolInstallerProgress.test.ts`, <!-- lint-docs-ignore -->
  `src/__tests__/webview/shared/cliDiagramInstall.test.ts`,
  `docs/adr/0024-transparent-long-running-operations.md`,
  `docs/site/03.diagrams/01.diagrams.md`,
  `specs/190-d2-install-retry/spec.md`, `debug.md`.

## Reviewer context

- One fresh bounded review subagent (`flow-review`), report-only, no edits.
- Inspected the diff, `specs/190-d2-install-retry/{spec.md,debug.md}`, the
  connected install client/host files and the focused test evidence: 5 suites /
  33 tests passed at review time; typecheck and eslint clean.
- Trigger: changed files under `src/shared/` and the installer download path.

## Findings and resolutions

- low `src/__tests__/services/diagramToolInstallerProgress.test.ts:121`: real <!-- lint-docs-ignore -->
  20 ms timer in retry test could flake under CI load. Resolved: raised the
  test inactivity timeout to 1 s.
- low `diagramToolInstaller.test.ts:125-163`, retry test: no assertion capped <!-- lint-docs-ignore -->
  retries at exactly two attempts. Resolved: both terminal stall tests assert
  `fetch` call count is 2.
- low `diagramToolInstallerProgress.test.ts`: external abort did not retry <!-- lint-docs-ignore -->
  untested. Resolved: added "does not retry when the caller cancels the
  install" asserting one fetch call and the cancel message. Mid-body stall
  followed by a successful retry remains covered only as a terminal stall
  (same retry path as pre-header); deferred as redundant.
- low `src/services/diagramToolInstaller.ts:483`: retry phase could emit after <!-- lint-docs-ignore -->
  an external abort landed between attempts. Resolved: abort is checked before
  reporting `retrying` and before a second fetch.
- low `src/services/diagramToolInstaller.ts:107`: "timed out after a minute" <!-- lint-docs-ignore -->
  wording versus 30 s per attempt. Dispositioned: two 30 s attempts equal one
  minute from the last data progress (the `retrying` event resets the webview
  timer), and the wording matches the existing shared failure contract.
- low `spec.md:57,65`: referenced `review.md` did not exist yet. Resolved: this
  artifact.

## Tests and residual risk

- Focused Jest after review fixes: 5 suites / 34 tests passed; eslint clean.
- No tests, typecheck or lint were run by the reviewer.
- Residual risk: the original user stall was never reproduced locally (clean
  Playwright and raw fetch succeeded); retry turns a transient stall into a
  recovered install, and both attempts failing still returns the existing
  actionable failure. Extraction/installing phases have no host inactivity
  timer and remain bounded only by the webview timer, unchanged from before.
