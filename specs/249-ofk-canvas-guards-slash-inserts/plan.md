# Implementation Plan: ofk-canvas-guards-slash-inserts

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-29

## Approach

1. Capture Scope 1 evidence from the retained 2902 VSIX (zip entries/index assets) and run a clean-profile Playwright Electron launch with temp user-data/extensions dirs, a Markdown note to activate Flow and the feature-tour `.openflow.json` sample opened from Quick Open; keep the screenshot and exact commands/results in `evidence/`.
2. Build one pure guard library `scripts/lib/ofkCanvasGuards.js` with require/dev decisions, stamp creation/loading/verification, index asset extraction, packaged-file checks and fetch decision; wire it into `scripts/build-ofk-canvas.js` (writes `flow-ofk-build.json`) and `scripts/verify-build.js` (require/prod checks, dev warnings); add `scripts/fetch-ofk-canvas-src.js`.
3. Wire require mode through `package.json` (`build:ofk-canvas:release`, `verify-build:release`, `build:release*`, `fetch:ofk-canvas`, `gate:release`), `scripts/run-release-gate.js`, `scripts/package.js`, `scripts/package-release.js` (including `--prebuilt`) and `scripts/release.mjs`.
4. Update the three canvas tests to fail (not skip/fallback) under `FLOW_REQUIRE_OFK_CANVAS=1`, tag the canvas specs `@smoke` so the branch gate runs them.
5. Add shared name/embed helpers; add catalogue entries/palette regeneration/search tests; add new typed messages and event wiring; implement `ofk.canvas` command, host handler and webview insert; add D2/DOT/Draw.io starter fence commands; refactor palette canvas create to share prompt/collision/name validation.
6. Focused Jest + typecheck + lint, then `flow-review` with retained `review.md`, fix findings, then require-mode full gate and explicit canvas Playwright/E2E runs. Commit and push the branch; stop for the finish token (no develop merge/push/publish).

## Architecture and contracts

- Scripts layer: CommonJS guard lib consumed by scripts/verify-build; no new runtime dependency.
- Shared layer: `ofkCanvasFile.ts` pure helpers; new typed message pair `CREATE_OPENFLOW_CANVAS` / `OPENFLOW_CANVAS_CREATED` in `src/shared/messageTypes.ts`; `ExtensionEventMap` + `EVENT_WIRING` pass-through for `ofk:create-canvas`.
- Host: `openflowCanvasCreateHandler.ts` exports a `HostPlugin`, registered in the handler barrel; provider exports prompt/create/empty-file helpers reused by palette command and handler.
- Webview: `ofk.canvas` command in core `editorCommands.ts` deletes the slash range and emits the typed event; `features/openflowCanvasInsert.ts` correlates requestId and inserts the existing openflow linked-content node; D2/DOT/Drawio fence inserts in `builtinCommands.ts`.
- Tests: new node/jsdom Jest suites and require-mode canvas Playwright/E2E guards.

## Files and layers

- `scripts/lib/ofkCanvasGuards.js`, `scripts/build-ofk-canvas.js`, `scripts/verify-build.js`, `scripts/fetch-ofk-canvas-src.js`, `scripts/run-release-gate.js`, `scripts/package.js`, `scripts/package-release.js`, `scripts/release.mjs`, `package.json` — build/guard CLI layer (unit tests + release build/verify).
- `src/shared/{ofkCanvasFile,messageTypes,ofkCommandMeta,editorCommandMeta}.ts`, `package.json`, `package.nls.json` — shared metadata/contracts (Jest meta/message tests + palette generator check).
- `src/editor/openflowCanvasProvider.ts`, `src/editor/handlers/{openflowCanvasCreateHandler,index}.ts` — host handlers (Jest handler/palette tests).
- `src/webview/core/{editorCommands,builtinCommands,extensionEventBus,extensionEventWiring}.ts`, `src/webview/features/{openflowCanvasInsert,index}.ts` — webview commands/insert (Jest jsdom tests; Playwright/E2E smoke).
- `src/__tests__/playwright/ofk-canvas.spec.ts`, `src/__tests__/e2e/{openflow-canvas,40-feature-tour}.spec.ts` — require-mode canvas tests.
- `specs/249-ofk-canvas-guards-slash-inserts/*` — spec/plan/tasks/checklist/evidence/review/handoff.

## Risks and out of scope

- External checkout availability on each machine: require mode now fails where the pinned checkout is absent; `npm run fetch:ofk-canvas` is the documented fix (network clone not exercised end-to-end here, decision logic unit-tested; no-op verified on SHITBOX).
- Draw.io fence has no inline renderer (spec D3); only valid starter XML is inserted.
- Fresh-profile direct `.openflow.json` open without a Markdown activation is recorded as a residual (spec D2), not fixed in this lane.
- No merge/push to `develop`, publish, version bump or docs deploy until Pepper's finish token.
