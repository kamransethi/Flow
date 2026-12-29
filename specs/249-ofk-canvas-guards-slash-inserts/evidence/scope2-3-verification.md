# Scope 2/3 verification log (2026-12-29, SHITBOX)

## Guard / fetch checks

- `npm test -- src/__tests__/architecture/ofkCanvasGuards.test.ts` -> 23 passed (require/dev build decisions, stamp, index assets, packaged listing, fetch decisions, build CLI dev skip/require fail, release wiring).
- `npm run build:ofk-canvas:release` -> `ofk-canvas: built dist\ofk-canvas from OpenFlowKit 2.2.0 (444 files, 16719293 bytes)`; stamp `dist/ofk-canvas/flow-ofk-build.json` recorded lock `2.2.0` / `1e87d40c7e55797a09c3c407308b95a5912c8571`, sourceHead same commit, fileCount 444, totalBytes 16719293.
- `node scripts/fetch-ofk-canvas-src.js --no-install` (default target `tmp/ofk-canvas-src`) cloned `https://github.com/openflowkit/openflowkit` and checked out `1e87d40c7e55797a09c3c407308b95a5912c8571` (detached), exit 0; printed `npm ci` step and reported ready at the pinned commit.
- `OPENFLOWKIT_SRC=<home checkout> node scripts/fetch-ofk-canvas-src.js --no-install` -> no-op success `already the pinned OpenFlowKit 2.2.0 (1e87d40c...); nothing to do`.
- `FLOW_REQUIRE_OFK_CANVAS=1 OPENFLOWKIT_SRC=<home checkout> npm run build:release:no-test` -> exit 1, `verify-build` failed because upstream checkout's `tmp/ofk-canvas-src/.env.example` was listed by `vsce ls` (the old `!**/.env.example` re-include overrode `tmp/`). Fixed `.vscodeignore` (`tmp/**`, `.tmp/**` after the negations; removed nested `.env.example` re-include) and reran `npm run verify-build:release` -> **PASSED** (`no scratch output or credentials; OpenFlowKit canvas files listed`, budgets green, eager JS 7,680,278 <= 7,700,000).

## Starter body validation

- D2 CLI on SHITBOX (`d2.exe`): `d2 tmp/starter.d2 tmp/starter-d2.svg` -> exit 0, 5,877 B SVG.
- Graphviz CLI (`dot.exe`): `dot -Tsvg -o tmp/starter-dot.svg tmp/starter.dot` -> exit 0, 1,385 B SVG.
- Draw.io starter is a valid `<mxfile>` XML in a ```drawio fence; no webview fence renderer exists (spec Decision D3).

## Focused Jest suites

- 112 focused tests across guard, meta/search, handler, palette, webview insert/commands, editorCommands, ofkEntryPoints and openflowCanvasProvider passed.
- Additional slash-range contract tests (`slashRangeContract.test.ts`, `diagramInsertCommands.test.ts`) -> 10 passed; `packaging.test.ts` -> passed after `.vscodeignore` change.
- `npm run lint`, `npm run typecheck`, `npm run lint:arch`, `npm run lint:message-contracts`, `npm run lint:command-registration` -> green.

## Gate / canvas runs

- `FLOW_REQUIRE_OFK_CANVAS=1 FLOW_PW_PORT=4407 npx playwright test src/__tests__/playwright/ofk-canvas.spec.ts` -> 2 passed (7.8s), both `@smoke ofk canvas bundle` tests ran against the real `dist/ofk-canvas` bundle (not skipped).
- `FLOW_REQUIRE_OFK_CANVAS=1 npm run test:e2e -- openflow-canvas` -> 1 passed (17.8s), `@smoke opens a .openflow.json file in its own tab` rendered the canvas in the real extension window.
- Require-mode `npm run gate` and explicit full canvas checks follow after review fixes.
