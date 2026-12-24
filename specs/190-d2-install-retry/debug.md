# Debug: D2 install inactivity timeout

## Observed vs expected

- Observed: in the extension development host, clicking Install D2 appeared to
  run for exactly one minute with no progress and then failed with the
  inactivity-timeout message. The Flow output log had only the install header,
  `Installing D2…`, and then the failure with the artifact URL at the 60-second
  mark.
- Expected: the install shows progress and succeeds on a working connection; a
  transient connection stall recovers without making the user click Retry.

## Reproduction attempt

- Failed run evidence: `1-Flow.log` from the extension host output channel in
  the user's VS Code log folder showed `10:17:22.378` start and `10:18:22.393`
  failure with the pinned D2 URL, and no progress lines between them. The
  host guard fires only when no response headers or body chunks arrive, so
  `fetch` never settled before the guard expired.
- Playwright `_electron` runs against real VS Code, a temporary workspace copy
  of `samples/feature-tour`, and a fresh user-data-dir downloaded the pinned
  D2 archive, verified its checksum, extracted `bin/d2.exe`, rendered the SVG
  diagram, and logged `Installed managed d2 0.12.0` in roughly 10 seconds.
  This succeeded for both the `.d2` file editor and the markdown fence.
- Raw Node `fetch` of the pinned URL succeeded repeatedly in about 0.2-0.6
  seconds; no system proxy was configured and DNS resolved normally.
- The user's host was an F5 debug host with installed extensions enabled; the
  fresh-profile Playwright run could not reproduce the stall, so the exact
  transient network/connection trigger remains unobserved.

## Root-cause hypothesis

The install path made a single `fetch` attempt. A connection that stalls
before response headers (or mid-body) is aborted by the 60-second inactivity
guard and reported as a terminal failure without trying a fresh connection.
On a flaky network path this turns a transient stall into a failed install,
even though a new connection usually succeeds immediately.

## Chosen fix and regression check

- Abort a stalled attempt after 30 seconds without progress (half the existing
  one-minute window), then retry once on a fresh connection. Report a
  `retrying` progress phase before the retry so both the webview timer and the
  output log show the recovery, and keep the combined worst case at about one
  minute before the same failure is returned.
- Regression check: `src/__tests__/services/diagramToolInstallerProgress.test.ts` <!-- lint-docs-ignore -->
  stubs the first `fetch` to hang and the second to return a valid test
  archive, then asserts the install succeeds, the first signal aborted, the
  second did not, and `retrying` appears before the final download progress.
  `src/__tests__/services/diagramToolInstaller.test.ts` <!-- lint-docs-ignore --> continues to assert a
  timeout when every attempt stalls, and
  `src/__tests__/webview/shared/cliDiagramInstall.test.ts` asserts the
  retrying progress model.
- Verification: focused Jest suites passed, and a Playwright VS Code E2E run
  installed and rendered D2 from the markdown fence with the new build.
