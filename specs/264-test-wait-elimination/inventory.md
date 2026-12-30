# Spec 264 — Flow test wait inventory

Baseline scan of fixed time waits in Jest, Playwright and E2E tests: `waitForTimeout`, non-zero `setTimeout` sleeps and `Atomics.wait` in `src/__tests__` and `harness/tests` (Playwright fixture pages under `src/__tests__/playwright/harness/` and 0 ms macrotask flushes are excluded). Line numbers are the baseline line numbers before Phase 2 edits.

## Summary

| Measure | Count |
| --- | ---: |
| Fixed-wait rows inventoried | 204 |
| `waitForTimeout` calls inventoried | 152 |
| `setTimeout` sleeps inventoried | 42 |
| `Atomics.wait` rows inventoried | 5 |
| Helper-sleep call sites inventoried | 5 |
| replace-with-condition | 90 |
| delete | 19 |
| justify-allowlist (90 guard keys + 5 helper-sleep call sites) | 95 |
| Removed fixed waits | 109 |
| Removed `waitForTimeout` calls | 107 |
| Removed declared wait time | 60,230 ms |

## Classifications

- **replace-with-condition** — replaced by a condition/event wait such as `expect.poll`, `waitForFunction`, `pollFrame`, a render-settle signal or an explicit DOM condition.
- **delete** — removed because the following assertion already auto-waits or the delay was redundant.
- **justify-allowlist** — kept and recorded with owner + reason in `harness/config/test-wait-allowlist.json`; the lint guard `npm run lint:test-waits` fails on any new unallowlisted fixed sleep.

## Inventory

### `harness/tests/cleanWorktrees.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 300 | setTimeout | 30000 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `harness/tests/finishFeature.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 362 | setTimeout | 30000 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `harness/tests/finishQueueIntegration.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 106 | setTimeout | 10 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `harness/tests/gateQueueIntegration.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 205 | setTimeout | 10 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 385 | setTimeout | 120 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 418 | setTimeout | 30 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 483 | setTimeout | 30 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 82 | Atomics.wait | ms | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `harness/tests/helpers/gateQueueWorker.js`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 66 | setTimeout | emitAfterMs | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 15 | Atomics.wait | ms | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `harness/tests/helpers/queueWorker.js`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 26 | Atomics.wait | holdMs | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `harness/tests/helpers/queuedFinish.js`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 15 | Atomics.wait | ms | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `harness/tests/lifecycleQueue.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 69 | setTimeout | 5 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `harness/tests/lifecycleQueueProcess.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 23 | setTimeout | 10 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `harness/tests/waveRunner.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 416 | setTimeout | 50 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 426 | setTimeout | 50 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/core/featureActivator.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 37 | setTimeout | 20 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/e2e/05-search-replace.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 35 | setTimeout | 400 | replace-with-condition | replaced with a deterministic frame/event wait |
### `src/__tests__/e2e/12-spreadsheet.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 25 | waitForTimeout | 500 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/e2e/17-knowledge-graph.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 24 | waitForTimeout | 400 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 43 | waitForTimeout | 400 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 45 | waitForTimeout | 400 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/e2e/22-selection-toolbar.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 29 | waitForTimeout | 500 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/e2e/23-mermaid-convert-to-drawing.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 42 | waitForTimeout | 500 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/e2e/28-linked-file-health.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 34 | waitForTimeout | 1000 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/e2e/29-pdf-viewer.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 21 | waitForTimeout | 500 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 218 | waitForTimeout | 1000 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/e2e/30-typing-and-sync.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 65 | waitForTimeout | 1500 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 186 | waitForTimeout | 2500 | delete | removed; the existing assertion already waits or the delay was redundant |
### `src/__tests__/e2e/31-save-fidelity.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 116 | waitForTimeout | 1500 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 146 | waitForTimeout | 1000 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 165 | waitForTimeout | 1500 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/e2e/33-agent-edit-review.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 40 | waitForTimeout | 2500 | delete | removed; the existing assertion already waits or the delay was redundant |
| 101 | waitForTimeout | 3000 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/e2e/35-html-outline.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 36 | waitForTimeout | 400 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/e2e/36-flow-home.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 38 | waitForTimeout | 400 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/e2e/37-large-repo-open.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 62 | waitForTimeout | 10000 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/e2e/38-office-viewer.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 22 | waitForTimeout | 500 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 44 | waitForTimeout | 500 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/e2e/40-feature-tour.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 119 | waitForTimeout | 400 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 156 | waitForTimeout | 350 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 167 | waitForTimeout | 300 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 189 | waitForTimeout | 500 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 267 | waitForTimeout | 800 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 314 | waitForTimeout | 800 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 345 | waitForTimeout | 800 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 397 | waitForTimeout | 800 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 94 | setTimeout | 2500 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/e2e/41-performance-p0.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 77 | waitForTimeout | 250 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 86 | waitForTimeout | 500 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 88 | waitForTimeout | 400 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 123 | waitForTimeout | 250 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 148 | waitForTimeout | 500 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 172 | waitForTimeout | 400 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 174 | waitForTimeout | 400 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 190 | waitForTimeout | 500 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 310 | waitForTimeout | 800 | delete | removed; the existing assertion already waits or the delay was redundant |
| 317 | waitForTimeout | 800 | delete | removed; the existing assertion already waits or the delay was redundant |
| 328 | waitForTimeout | 300 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 339 | waitForTimeout | 600 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 349 | waitForTimeout | 250 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 359 | waitForTimeout | 1200 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 381 | waitForTimeout | 150 | delete | removed; the existing assertion already waits or the delay was redundant |
| 383 | waitForTimeout | 400 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 390 | waitForTimeout | 400 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 396 | waitForTimeout | 400 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 398 | waitForTimeout | 400 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 412 | waitForTimeout | 50 | delete | removed; the existing assertion already waits or the delay was redundant |
### `src/__tests__/e2e/42-get-started-walkthrough.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 111 | waitForTimeout | 300 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/e2e/dmn.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 26 | waitForTimeout | 400 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/e2e/form.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 26 | waitForTimeout | 400 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/e2e/helpers/launch.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 274 | waitForTimeout | 5000 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 279 | waitForTimeout | 800 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 296 | waitForTimeout | 2000 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 326 | waitForTimeout | 500 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/e2e/helpers/record.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 29 | setTimeout | ms | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/e2e/ofk-file-editor.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 25 | waitForTimeout | 400 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/e2e/openflow-canvas.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 262 | waitForTimeout | 800 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/editor/diagramCustomEditors.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 218 | setTimeout | 10 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/editor/handlers/documentSyncHandler.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 179 | setTimeout | ms | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 182 | helper-sleep | 10 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/editor/handlers/modelerHandler.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 270 | setTimeout | 10 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/editor/htmlOutlineEditor.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 355 | setTimeout | 20 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/features/flow/linkGuardian/headingChange.integration.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 76 | setTimeout | 10 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/features/flow/linkGuardian/linkIntegrityPipeline.integration.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 244 | setTimeout | 5 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/features/gitSync/gitSyncService.realgit.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 67 | setTimeout | ms | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/features/plugins/pythonEnv.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 286 | helper-sleep | 1 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/helpers/sideBundles.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 21 | Atomics.wait | ms | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/playwright/block-navigation.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 58 | setTimeout | 30 | replace-with-condition | replaced with a deterministic frame/event wait |
### `src/__tests__/playwright/content-rhythm.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 47 | waitForTimeout | 300 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 166 | waitForTimeout | 100 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/playwright/editor-console.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 45 | waitForTimeout | 150 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/playwright/excalidraw.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 113 | waitForTimeout | 500 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 141 | waitForTimeout | 500 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 191 | waitForTimeout | 500 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 209 | waitForTimeout | 500 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/playwright/graph-bloom-layout.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 419 | waitForTimeout | 220 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 690 | waitForTimeout | 200 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 737 | waitForTimeout | 200 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 784 | waitForTimeout | 200 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/playwright/graph-bloom.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 304 | waitForTimeout | 120 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 324 | waitForTimeout | 80 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 330 | waitForTimeout | 80 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 484 | waitForTimeout | 220 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/playwright/graph-folder-view.visual.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 49 | waitForTimeout | 250 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/playwright/graph-missing-note.visual.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 49 | waitForTimeout | 250 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/playwright/graph-polish.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 19 | waitForTimeout | 600 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 189 | waitForTimeout | 200 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/playwright/graph-webview.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 1012 | waitForTimeout | 2400 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 1055 | waitForTimeout | 250 | delete | removed; the existing assertion already waits or the delay was redundant |
### `src/__tests__/playwright/html-outline-panel.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 277 | waitForTimeout | 150 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/playwright/ironcalc-embed.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 117 | waitForTimeout | NOAUTOSAVEWAITMS | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/playwright/link-serialization.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 26 | waitForTimeout | 100 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/playwright/office-panel.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 341 | waitForTimeout | 250 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 351 | waitForTimeout | 250 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/playwright/panel-overflow-geometry.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 31 | waitForTimeout | 180 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 571 | waitForTimeout | 100 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 607 | waitForTimeout | 200 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 639 | waitForTimeout | 300 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 654 | waitForTimeout | 100 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 677 | waitForTimeout | 150 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/playwright/panel-overflow-vendor.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 54 | waitForTimeout | 1200 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 96 | waitForTimeout | 1200 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 127 | waitForTimeout | 250 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 163 | waitForTimeout | 250 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 193 | waitForTimeout | 250 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 249 | waitForTimeout | 200 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/playwright/pdf-panel.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 244 | waitForTimeout | 1000 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/playwright/review-comments.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 499 | waitForTimeout | 50 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 590 | waitForTimeout | 50 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 603 | waitForTimeout | 50 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 619 | waitForTimeout | 50 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 794 | waitForTimeout | 60 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 830 | waitForTimeout | 40 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 839 | waitForTimeout | 60 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 857 | waitForTimeout | 60 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/playwright/serialization.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 34 | waitForTimeout | 100 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/playwright/settings.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 177 | waitForTimeout | 200 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/playwright/sheet-panel.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 307 | waitForTimeout | 120 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 320 | waitForTimeout | 180 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/playwright/spell-check.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 88 | waitForTimeout | 1200 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 148 | waitForTimeout | 200 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/playwright/spreadsheet.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 194 | waitForTimeout | 300 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 322 | waitForTimeout | 200 | delete | removed; the existing assertion already waits or the delay was redundant |
| 353 | waitForTimeout | 200 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 376 | waitForTimeout | 200 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 396 | waitForTimeout | 200 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 443 | waitForTimeout | 400 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 453 | waitForTimeout | 400 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/playwright/surface-consistency.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 147 | waitForTimeout | 120 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 197 | waitForTimeout | 60 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 216 | waitForTimeout | 120 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/playwright/table-serializer.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 24 | waitForTimeout | 80 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/playwright/table-width.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 118 | waitForTimeout | 1000 | delete | removed; the existing assertion already waits or the delay was redundant |
### `src/__tests__/playwright/themes.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 87 | waitForTimeout | 300 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 203 | waitForTimeout | 100 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/playwright/visual.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 148 | waitForTimeout | 300 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 189 | waitForTimeout | 50 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 191 | waitForTimeout | 50 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 193 | waitForTimeout | 200 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 253 | waitForTimeout | 300 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 272 | waitForTimeout | 100 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 285 | waitForTimeout | 200 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 333 | waitForTimeout | 100 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 392 | waitForTimeout | 200 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/playwright/wikilinks-integration.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 37 | waitForTimeout | 100 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
### `src/__tests__/playwright/wikilinks-stress.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 38 | waitForTimeout | 100 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 56 | waitForTimeout | 50 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 364 | waitForTimeout | 200 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 409 | waitForTimeout | 200 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 450 | waitForTimeout | 150 | delete | removed; the existing assertion already waits or the delay was redundant |
| 483 | waitForTimeout | 150 | delete | removed; the existing assertion already waits or the delay was redundant |
| 513 | waitForTimeout | 150 | delete | removed; the existing assertion already waits or the delay was redundant |
| 541 | waitForTimeout | 150 | delete | removed; the existing assertion already waits or the delay was redundant |
### `src/__tests__/playwright/wikilinks.spec.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 42 | waitForTimeout | 100 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 228 | waitForTimeout | 600 | delete | removed; the existing assertion already waits or the delay was redundant |
| 272 | waitForTimeout | 600 | delete | removed; the existing assertion already waits or the delay was redundant |
| 309 | waitForTimeout | 600 | delete | removed; the existing assertion already waits or the delay was redundant |
| 420 | waitForTimeout | 100 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 444 | waitForTimeout | 100 | delete | removed; the existing assertion already waits or the delay was redundant |
| 509 | waitForTimeout | 120 | replace-with-condition | replaced with expect.poll, waitForFunction, pollFrame, render settle or event condition |
| 527 | waitForTimeout | 50 | delete | removed; the existing assertion already waits or the delay was redundant |
| 541 | waitForTimeout | 100 | delete | removed; the existing assertion already waits or the delay was redundant |
### `src/__tests__/services/autoInstaller.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 211 | setTimeout | 10 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 229 | setTimeout | 10 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 249 | setTimeout | 10 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 273 | setTimeout | 10 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 294 | setTimeout | 10 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/services/captureStdout.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 41 | setTimeout | 10000 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/services/diagramCli.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 142 | setTimeout | 5000 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/services/semanticIndex.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 77 | setTimeout | ms | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 105 | helper-sleep | 60 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 126 | helper-sleep | 100 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 139 | helper-sleep | 20 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/webview/auditDocument.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 74 | setTimeout | 10 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 104 | setTimeout | 10 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/webview/core/externalUpdateQueue.review.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 31 | setTimeout | ms | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/webview/core/externalUpdateQueue.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 60 | setTimeout | ms | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 77 | setTimeout | ms | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
| 99 | setTimeout | ms | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/webview/features/emojiPicker.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 48 | setTimeout | 50 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/webview/features/linkPopoverBehaviour.test.ts`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 180 | setTimeout | 50 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/webview/toolbar/selectionBarKeyboard.test.tsx`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 188 | setTimeout | 50 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
### `src/__tests__/webview/toolbar/toolbarRoving.test.tsx`

| Line | Kind | Duration | Classification | Note |
| ---: | --- | --- | --- | --- |
| 261 | setTimeout | 50 | justify-allowlist | allowlisted with owner + reason in harness/config/test-wait-allowlist.json |
