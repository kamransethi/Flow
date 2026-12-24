# Defect Record: d2-install-retry

**Spec**: `190-d2-install-retry`
**Mockup**: `(manual)`
**Created**: 2026-12-21
**Status**: Implemented (2026-12-21)
**Workflow**: record

## Sections

- Problem
- Method
- Findings
- Outcome
- Files

## Problem

A D2 0.12.0 install clicked in the Flow extension development host failed
after exactly 60 seconds with "The download timed out after a minute without
progress. Check your connection and try again." The output log showed the
install header and starting line, then no progress at all before the failure.
The single download attempt had no recovery path for a stalled connection.

## Method

- Read the extension host output log from the failed run and compared its
  timestamps and lines with the installer guard and host helpers.
- Reproduced the user flow in real VS Code through Playwright `_electron`
  with a clean profile, the feature-tour workspace, and the same pinned D2
  release URL; verified the download, checksum, extraction, SVG render and
  output log lines.
- Probed raw Node `fetch` and DNS/proxy settings on the same machine.
- Added a focused installer test that stalls the first fetch attempt and
  succeeds on the second, then verified the happy path again through
  Playwright.

## Findings

The failed run logged no download progress between the `Installing D2…` line
at 10:17:22.378 and the timeout at 10:18:22.393; the host guard fired before
`fetch` resolved response headers. Clean Playwright runs from both the `.d2`
file editor and a markdown `d2` fence downloaded and rendered in seconds, and
raw Node fetches were consistent. DNS and system proxy settings were normal,
so the exact trigger of the user's stall could not be reproduced; it is
consistent with a transient connection stall in the extension host.

## Outcome

`installDiagramTool` now aborts a stalled attempt after 30 seconds without
progress and retries once on a fresh connection. The retry emits a `retrying`
progress phase that resets the webview's 60-second timer and logs
`Retrying D2…` in the output channel; both attempts together stay inside the
existing one-minute failure window. If both attempts stall, the in-flight
entry clears and the same actionable failure offers Retry. See
[debug.md](debug.md) for the reproduction, root-cause evidence and regression
check, and [review.md](review.md) for the independent review.

## Files

| File | Role |
| --- | --- |
| `specs/190-d2-install-retry/spec.md` | This defect record |
| `specs/190-d2-install-retry/debug.md` | Reproduction, evidence and regression check |
| `specs/190-d2-install-retry/review.md` | Fresh-agent review artifact |
| `src/services/diagramToolInstaller.ts` <!-- lint-docs-ignore --> | Per-attempt inactivity guard and fresh-connection retry (removed by spec 194) |
| `src/shared/cliDiagramTypes.ts` | `retrying` install phase (removed by spec 194) |
| `src/shared/cliDiagramInstallProgress.ts` <!-- lint-docs-ignore --> | Progress label/reason for the retrying phase (removed by spec 194) |
| `src/__tests__/services/diagramToolInstallerProgress.test.ts` <!-- lint-docs-ignore --> | Regression test for stalled-attempt retry (removed by spec 194) |
| `src/__tests__/webview/shared/cliDiagramInstall.test.ts` | Retrying progress model assertion |
| `docs/adr/0024-transparent-long-running-operations.md` | Retry policy and enforcement note |
| `docs/site/03.diagrams/01.diagrams.md` | User-facing CLI setup note |
