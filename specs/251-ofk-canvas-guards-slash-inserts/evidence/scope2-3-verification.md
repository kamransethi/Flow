# Scope 2/3 verification log (2026-12-29, SHITBOX)

## Guard / fetch checks

- `npm test -- src/__tests__/architecture/ofkCanvasGuards.test.ts` -> 23 passed (require/dev build decisions, stamp, index assets, packaged listing, fetch decisions, build CLI dev skip/require fail, release wiring).
- `npm run build:ofk-canvas:release` -> `ofk-canvas: built dist\ofk-canvas from OpenFlowKit 2.2.0 (444 files, 16719293 bytes)`; stamp `dist/ofk-canvas/flow-ofk-build.json` recorded lock `2.2.0` / `1e87d40c7e55797a09c3c407308b95a5912c8571`, sourceHead same commit, fileCount 444, totalBytes 16719293.
- `node scripts/fetch-ofk-canvas-src.js --no-install` (default gitignored fetch clone `ofk-canvas-src`) cloned `https://github.com/openflowkit/openflowkit` and checked out `1e87d40c7e55797a09c3c407308b95a5912c8571` (detached), exit 0; printed `npm ci` step and reported ready at the pinned commit.
- `OPENFLOWKIT_SRC=<home checkout> node scripts/fetch-ofk-canvas-src.js --no-install` -> no-op success `already the pinned OpenFlowKit 2.2.0 (1e87d40c...); nothing to do`.
- `node scripts/fetch-ofk-canvas-src.js --no-install` on the fetched `ofk-canvas-src` clone (pinned commit, no `node_modules/vite`) -> exit 0, prints `node_modules/vite is missing` and `Run "npm ci" in <target>` (install step not executed here; home checkout already has node_modules).
- `FLOW_REQUIRE_OFK_CANVAS=1 OPENFLOWKIT_SRC=<home checkout> npm run build:release:no-test` -> exit 1, `verify-build` failed because the upstream checkout's nested `.env.example` inside the fetched clone was listed by `vsce ls` (the old nested re-include overrode the scratch-dir exclusion). Fixed `.vscodeignore` (scratch-dir globs placed after the env negations; removed the nested `.env.example` re-include) and reran `npm run verify-build:release` -> **PASSED** (`no scratch output or credentials; OpenFlowKit canvas files listed`, budgets green, eager JS 7,680,278 <= 7,700,000).

## Starter body validation

- D2 CLI on SHITBOX (`d2.exe`): `d2 starter.d2 starter-d2.svg` -> exit 0, 5,877 B SVG.
- Graphviz CLI (`dot.exe`): `dot -Tsvg -o starter-dot.svg starter.dot` -> exit 0, 1,385 B SVG.
- Draw.io starter is a valid `<mxfile>` XML in a ```drawio fence; no webview fence renderer exists (spec Decision D3).

## Focused Jest suites

- 112 focused tests across guard, meta/search, handler, palette, webview insert/commands, editorCommands, ofkEntryPoints and openflowCanvasProvider passed.
- Additional slash-range contract tests (`slashRangeContract.test.ts`, `diagramInsertCommands.test.ts`) -> 10 passed; `packaging.test.ts` -> passed after `.vscodeignore` change.
- `npm run lint`, `npm run typecheck`, `npm run lint:arch`, `npm run lint:message-contracts`, `npm run lint:command-registration` -> green.
- Review fixes (commit `abafcfa`): canvas names reject `()` (+ round-trip test); handler requires message `documentPath` to resolve to `ctx.document.uri.fsPath`; fetch uses `execFileSync` git / `execSync` npm with cwd and checks `node_modules/vite`; collision `stat` treats only FileNotFound/ENOENT as absent; pending request id bounded to latest; dev verify output no longer claims canvas listed on warnings. Focused suites after fixes: 44 passed (guard/handler/insert), 99 passed across 8 focused suites.

## Merged-tree gate (final integration)

- **Passed** on `b7d53ba` (merge of `origin/develop` `502db66` + spec 251) with `FLOW_REQUIRE_OFK_CANVAS=1 OPENFLOWKIT_SRC=<SHITBOX pinned checkout> GIT_CONFIG_NOSYSTEM=1 npm run gate`: `build:debug` 59.0s, `lint:all` 25.6s, Jest 893 passed suites / 9755 passed tests (1 skipped suite, 40 skipped tests, 3 todo), Playwright smoke 216 passed (incl. both `ofk-canvas` @smoke tests actually running), E2E smoke 14 passed (incl. feature-tour canvas and `openflow-canvas` @smoke), visual 37 passed (doctor-refreshed snapshots, no edits), `gate: passed, HEAD stamped.`

## Gate / canvas runs

- **Branch gate before integration passed** on HEAD `edff8db` with `FLOW_REQUIRE_OFK_CANVAS=1 OPENFLOWKIT_SRC=<pinned SHITBOX checkout> GIT_CONFIG_NOSYSTEM=1 npm run gate`:
  - `build:debug` 29.8s (rebuilt canvas: 444 files / 16,719,293 bytes, stamp written)
  - `lint:all` 25.3s
  - `test` 92.7s — `Test Suites: 1 skipped, 888 passed, 888 of 889 total`; `Tests: 40 skipped, 3 todo, 9717 passed, 9760 total`
  - `test:playwright:smoke` 146.7s — `209 passed`; gate log lines show `ok 140 ... @smoke ofk canvas bundle › draws, stays airgapped, hides AI, Share and Connect, and reports edits (1.5s)` and `ok 141 ... @smoke ofk canvas bundle › REPLACE swaps the document in place (1.5s)` actually ran
  - `test:e2e:smoke` 209.8s — `14 passed`; includes `ok 10 ... @smoke opens the HTML outlines, previews and the OpenFlowKit canvas (35.4s)` and `ok 14 ... @smoke opens a .openflow.json file in its own tab (9.0s)`
  - `test:visual` 53.3s — `37 passed` / `8 skipped`
  - `gate: passed, HEAD stamped.`
- Earlier gate on `e446257` also passed with the same levels; first gate attempt failed on the `Graphviz` proper-name test (fixed) and SHITBOX `core.autocrlf` realgit tests (run gate with `GIT_CONFIG_NOSYSTEM=1`).
- `FLOW_REQUIRE_OFK_CANVAS=1 FLOW_PW_PORT=4407 npx playwright test src/__tests__/playwright/ofk-canvas.spec.ts` -> 2 passed (7.8s), both `@smoke ofk canvas bundle` tests ran against the real `dist/ofk-canvas` bundle (not skipped).
- `FLOW_REQUIRE_OFK_CANVAS=1 npm run test:e2e -- openflow-canvas` -> 1 passed (17.8s), `@smoke opens a .openflow.json file in its own tab` rendered the canvas in the real extension window.
- Reviewer re-review: all prior High/Medium resolved in `abafcfa`; Low follow-ups in `02d1f31`; retained in `review.md`.
- Activation follow-up: explicit `onCustomEditor:<viewType>` events for all 12 custom editors; focused `paletteManifest.test.ts` (+ `flowHomeContributions`, `diagramRegistry`) 63 passed; branch VSIX clean-profile direct-open proof in `scope1-branch-direct-open.md` (activation log `onCustomEditor:flow.openflowCanvas`, canvas rendered).
