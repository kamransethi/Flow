# Review: manual-cli-diagram-install

## Scope and base

- Base SHA: `df68977` (`develop`); reviewed diff `git diff df68977..7dc9cd8`.
- Changed areas: managed diagram installer removal, CLI error/storefront model, shared message payloads, diagram registry JSON/generator/generated output, activation wiring, ADR 0021/0024/0028, README, diagrams site doc, harness lint entry for long-running operations, and related Jest/Playwright tests.

## Reviewer context

- One fresh bounded review subagent (`ses_d665175c1ffe6V7gy3JmJtCeD6`), read-only, report-only, no edits.
- Inspected `specs/194-manual-cli-diagram-install/{spec.md,plan.md}`, the reviewed diff and connected files listed in the brief (services, host, webview, shared registry, harness lint, docs/ADRs, tests).
- Focused evidence provided: 7 Jest suites / 42 tests, 56 harness lint tests, 4 focused Playwright cli-diagram tests, `lint:all`, `typecheck`, `lint:docs`, `lint:specs`, `lint:arch`, `lint:diagram-registry`, `lint:dead-code`.

## Findings and resolutions

- medium `samples/feature-tour/STRESS_TEST_DOC.md:30,194,219,337`, `samples/feature-tour/README.md:20,32`: user-facing tour text still described Install and managed/pinned downloads. Resolved: updated to Open download page + Check again and PATH-installed CLIs.
- low `AGENTS.md:67`: invariant still named managed install artifacts in `diagramFormats.json`. Resolved: now says install download pages; `npm run generate:diagram-registry` remains the check.
- low `src/webview/extensions/cliDiagram.ts:5`: header comment described the removed Install action. Resolved.
- low `src/shared/diagramFormats.ts:4`, `src/services/diagramCli.ts:183`: stale managed-install comments. Resolved.
- low `src/services/diagramCli.ts:189`: unused `resetDiagramCliInstallStateForTest` duplicated the availability reset and predated this diff. Resolved: deleted.
- low `src/__tests__/core/longRunningOperation.test.ts:60` (and line 75): fixture text still says "Install D2". Dispositioned: cosmetic test fixture only, no production or user-facing wording; deferred.

No critical or high findings. No leftover install message types, imports or managed-install code paths were found.

## Tests and residual risk

- After review fixes: focused cli-diagram Jest suites, `lint:all`, `test:visual` (44 passed), then `npm run gate` green on the committed branch HEAD `b03e471` (build, lint, Jest, Playwright smoke, E2E smoke, visual).
- One unrelated flaky failure in `src/__tests__/editor/diagramCustomEditors.test.ts` during a full Jest pass passed in isolation and in the next gate run.
- Residual risk: tools previously installed in `<globalStorageUri>/tools` are no longer discovered (they remain on disk); users install the CLI on PATH from the vendor page and choose Check again.
