# Flow review — ofk-canvas-guards-slash-inserts (spec 251)

- **Reviewer**: one bounded fresh `flow-review` subagent session `ses_d3d5d654effeubsoColjZEqsli` (no edits, no nested agents)
- **Reviewed scope**: base `origin/develop` `42740e0` to initial branch commit `a3e4bbd`; fixes re-reviewed on `a3e4bbd..abafcfa`; Low follow-ups in the final commit.
- **Files inspected**: `scripts/lib/ofkCanvasGuards.js`, `scripts/{build-ofk-canvas,verify-build,fetch-ofk-canvas-src,run-release-gate,package,package-release}.js`, `scripts/release.mjs`, `package.json`, `.vscodeignore`, `src/shared/{ofkCanvasFile,ofkCommandMeta,editorCommandMeta,diagramCommandMeta}.ts`, `src/shared/payloads/{panelPayloads,openflowCanvasCreatePayloads}.ts`, `src/shared/messageTypes.ts`, `src/editor/{openflowCanvasProvider.ts,handlers/openflowCanvasCreateHandler.ts,handlers/index.ts}`, `src/webview/core/{editorCommands,builtinCommands,extensionEventBus,extensionEventWiring}.ts`, `src/webview/features/{openflowCanvasInsert.ts,index.ts}`, `src/webview/extensions/{linkedContentExternalParser,LinkedContentNode}.ts`, the new/changed Jest/Playwright/E2E tests, and `specs/251-ofk-canvas-guards-slash-inserts/`.

## Findings and resolutions (round 1 — `a3e4bbd`)

| Severity | Location | Finding | Resolution |
| --- | --- | --- | --- |
| High | `src/shared/ofkCanvasFile.ts`, `src/webview/extensions/linkedContentExternalParser.ts` | Names with parentheses (`Chart (v1)`) produced `![Chart (v1)](./Chart (v1).openflow.json)` which the parser regex rejects, losing the embed on reopen. | `canvasNameError` rejects `()` (and strips them from alt as defence); tests reject `Chart (v1)`/`a)b` and round-trip a spaced valid name (`openflowCanvasFileCreate.test.ts`, `openflowCanvasInsert.test.ts`). |
| High | `.vscodeignore` at `a3e4bbd` | The nested env-example re-include allowed `.env.example` inside the fetched clone, so `vsce ls` listed scratch files and `verify-build:release` failed after fetch. | Fixed in `58c6c96`: scratch-dir exclusion globs placed after the env negations, nested env-example re-include removed (root re-include kept); packaging test pins ordering; verify-build:release passed with the fetched clone present. |
| Medium | `src/editor/handlers/openflowCanvasCreateHandler.ts` | Host trusted the webview-supplied absolute `documentPath`; stale/spoofed path could write elsewhere and prompt hid the folder. | Handler requires `path.resolve(documentPath) === path.resolve(ctx.document.uri.fsPath)` and uses `ctx.document.uri`; mismatch logs/warns and does nothing; prompt shows the target folder; tests added. |
| Medium | `scripts/fetch-ofk-canvas-src.js` | `shell:true` + args array on Windows broke paths with spaces and allowed shell metacharacters; `cd "..." && npm ci` hint failed in PowerShell. | `execFileSync("git", args)` (no shell), `execSync("npm ci", { cwd })`, platform-neutral `Run "npm ci" in <dir>` hint. |
| Medium | `scripts/fetch-ofk-canvas-src.js`, `scripts/lib/ofkCanvasGuards.js` | `hasNodeModules` only tested `node_modules` existence; empty/partial dir made fetch no-op while build demanded `node_modules/vite`. | Both now key off `node_modules/vite` (`hasVite` in `decideCanvasFetch`); fetch prints install hint on the pinned `tmp` clone without vite. |
| Medium | `src/editor/openflowCanvasProvider.ts` | `canvasFileExists` treated every `stat` error as absent then overwrote; palette prompt could reject unhandled. | Only `FileNotFound`/`ENOENT`/missing-file messages count as absent; other errors rethrow; palette prompt/write/open wrapped in `try` with warning; permission-error test added. |
| Low | `src/webview/features/openflowCanvasInsert.ts` | Cancelled/failed prompts never replied, so pending request ids accumulated. | Pending set now holds only the latest request; a newer request supersedes older replies; test added. |
| Low | `scripts/verify-build.js` | Dev success line claimed canvas listed even with warnings. | Success line states canvas listing only in require mode or with no canvas warnings. |
| Low | `src/__tests__/architecture/ofkCanvasGuards.test.ts` | Wiring test only checked env comment text. | Asserts the actual env literal and `execSync`/`run`/`spawnSync` env arguments; fetch CLI refusal test added. |

## Re-review (round 2 — `abafcfa`)

Reviewer verdict: all prior High/Medium findings resolved in `abafcfa`; remaining findings Low:

- **Low** `src/editor/openflowCanvasProvider.ts:430-432` palette prompt outside `try` -> fixed (prompt moved inside `try`).
- **Low** `src/shared/ofkCanvasFile.ts` Windows reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1-9`, `LPT1-9`) accepted -> fixed in `canvasNameError` with tests.
- **Low** release-wiring test still weak -> strengthened to assert actual env literals/spawn arguments; executing full `package-release --prebuilt`/`run-release-gate` remains covered by the real release build/verify and gate steps, not unit-spawned in Jest (would package/VSIX).
- **Low** `review.md` absent -> this file.

## Tests run and residual risk

- Focused Jest: guard/fetch/handler/palette/insert/commands/slash-range/packaging/meta suites green (23 guard tests, 44 guard+handler+insert after fixes, 99 across 8 focused suites; full gate below).
- `FLOW_REQUIRE_OFK_CANVAS=1 OPENFLOWKIT_SRC=<home checkout> npm run build:release:no-test` and `npm run verify-build:release` -> passed after `.vscodeignore` fix.
- `FLOW_REQUIRE_OFK_CANVAS=1 FLOW_PW_PORT=4407 npx playwright test src/__tests__/playwright/ofk-canvas.spec.ts` -> 2 passed; `FLOW_REQUIRE_OFK_CANVAS=1 npm run test:e2e -- openflow-canvas` -> 1 passed.
- Residual risks: TOCTOU between collision `stat` and `workspace.fs.writeFile` remains (small window; VS Code fs has no exclusive create); `npm ci` in the fetched clone was not executed (home pinned checkout already has node_modules); activation events for all custom editors fixed and proved in `evidence/scope1-branch-direct-open.md` (cold CLI file-argument startup ordering remains a VS Code scan-timing note); drawio fence has no inline renderer (spec D3).
- Require-mode full `npm run gate`: **passed** on `edff8db` with `FLOW_REQUIRE_OFK_CANVAS=1 OPENFLOWKIT_SRC=<SHITBOX pinned checkout> GIT_CONFIG_NOSYSTEM=1 npm run gate`; all levels green (`build:debug`, `lint:all`, Jest 888 passed suites/9717 tests, Playwright smoke 209 passed incl. 2 `ofk-canvas` @smoke tests actually running, E2E smoke 14 passed incl. feature-tour canvas + `openflow-canvas` @smoke, visual 37 passed/8 skipped) and HEAD stamped; details in `evidence/scope2-3-verification.md`. Final docs/handoff commit is docs-only after that gate.
- **Integration delta**: merged `origin/develop` `502db66` cleanly as `1454183` (no conflicts; no shared/message-contract file changed materially during integration; overlap only package.json, architecture baseline, flowHomeContributions test; generated checks and registry parity 28/24 green), so no re-review was triggered; details in `evidence/merged-integration.md`.
