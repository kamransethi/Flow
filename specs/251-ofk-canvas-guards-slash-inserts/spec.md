# Feature Specification: ofk-canvas-guards-slash-inserts

**Spec**: `251-ofk-canvas-guards-slash-inserts`
**Mockup**: `(manual)`
**Created**: 2026-12-29
**Status**: Implemented (2026-12-29)
**Workflow**: spec-kit

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Decisions
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: prove the 2902 RC VSIX actually carries a working OpenFlowKit canvas; make release builds fail loudly when the pinned external OpenFlowKit canvas bundle is missing, mismatched or unstamped; add the missing slash/block/palette inserts for an OpenFlowKit canvas, D2, Graphviz DOT and Draw.io; fix drawing/Mermaid search labels and keywords.
- **Scope**: Scope 1 evidence from the retained 2902 VSIX; Scope 2 `scripts/build-ofk-canvas.js`, `scripts/verify-build.js`, new `scripts/lib/ofkCanvasGuards.js`, `scripts/fetch-ofk-canvas-src.js`, `scripts/run-release-gate.js`, packaging/release scripts and package scripts, canvas Playwright/E2E require-mode guards, guard unit tests; Scope 3 catalogue metadata, generated palette, `ofk.canvas` host round-trip (new typed messages, handler, webview insert), palette command collision/name rules, D2/DOT/Draw.io starter fences, tests.
- **Assumptions / exclusions**: no publish, no version bump, no docs deploy, no merge/push to develop before Pepper's finish token; no network dependency in tests; no `CREDENTIALS.env`/`*.env` reads; neutral examples only.
- **Confirmed paraphrase**: unattended brief `FLOW-OFK-Slash-2026-12-29/OPENCODE-BRIEF.md`; decisions settled by Pepper, implemented as written except where the code contradicts a premise (recorded in Decisions). <!-- lint-docs-ignore -->
- **Pepper follow-up (2026-12-29)**: update (1) serial finish queue is toolbar Wave 0+1 -> Left Panel flag-drop -> spec221 regression -> flow doctor (248) -> this OFK lane -> comments/slash (250), still stop ready with no develop merge/push; (2) initial collision check found no toolbar branch on origin/local (`evidence/branch-number-check.md`), then Sync chat ruled toolbar owns 249 and this lane renumbered 249 -> 251 (final: 248 doctor, 249 toolbar, 250 comments, 251 OFK); (3) slash-range contract: every slash-chosen command (including `ofk.canvas` confirm/cancel/collision/untitled and `d2`/`dot`/`drawio`) must replace the typed slash text with no leftover `/canvas` etc.; `ofk.canvas` is not added to `IGNORES_RANGE` (blockMenu.ts allowlist is being removed by the comments lane).

## Approaches considered

- **Option 1 (chosen)**: one shared guard library (`scripts/lib/ofkCanvasGuards.js`) used by the build script, verify-build and fetch script; a build stamp under `dist/ofk-canvas/`; require mode explicitly set by env `FLOW_REQUIRE_OFK_CANVAS=1` and/or `--require`, with release package scripts using `--require`/the env; a typed message pair plus a small host handler and webview feature for `ofk.canvas`.
- **Option 2**: duplicate checks inline in each script. Rejected: drift between build/verify/package entry points and no unit-testable decision logic.
- **Option 3**: make dev builds fail without the checkout. Rejected by the brief: dev mode keeps skipping/warning; only release paths require.

## Problem

The pinned OpenFlowKit canvas checkout is external and optional for dev builds. `build-ofk-canvas.js` exits 0 silently when it is missing, `verify-build.js` only checks `dist/ofk-canvas/index.html`, canvas tests skip without the bundle, and some packaging entry points could run a prebuilt or partial dist. Separately the slash/block catalogue has no canvas file insert, no D2/DOT/Draw.io fence inserts, Mermaid is not searchable by its own name, Excalidraw's item is labelled only "Insert drawing", and the existing palette canvas command silently opens an existing file on collision and inserts no embed when invoked from a note.

## User scenarios

- As a maintainer cutting a release, a missing checkout/node_modules, wrong checkout HEAD or unstamped canvas makes the release build fail with a fix, instead of shipping a VSIX without a canvas.
- As a user, typing `canvas`, `openflowkit`, `ofk`, `d2`, `dot`, `graphviz`, `drawio`, `excalidraw` or `mermaid` in the block/slash menu finds the right insert near the top.
- As a user, choosing **Insert OpenFlowKit canvas** from a saved note prompts for a name, creates `<name>.openflow.json` beside that note, inserts `![name](./<name>.openflow.json)` into the note, and opens the canvas; cancelling changes only the slash text, collisions re-prompt instead of overwriting/opening the existing file, and an untitled note warns and inserts nothing.
- As a user, **New OpenFlowKit canvas** from the palette also re-prompts on collision and validates names.
- As a user, **Insert D2 diagram**, **Insert Graphviz DOT diagram** and **Insert Draw.io diagram** insert starter fences.

## Requirements

- **FR-001**: Scope 1 evidence records the retained 2902 VSIX canvas entries (count + bytes), the resolved `index.html` asset references and a clean-profile launch proving the canvas editor renders, with exact method and result.
- **FR-002**: Require mode (`FLOW_REQUIRE_OFK_CANVAS=1` and/or `--require`) in `build-ofk-canvas.js` fails non-zero with an actionable fix when the checkout, `package.json`/`src/index.tsx`, `node_modules/vite` or HEAD is missing/undeterminable or HEAD differs from the locked commit; dev mode keeps skip-with-one-line/exit 0 and warns on mismatch. <!-- lint-docs-ignore -->
- **FR-003**: A successful canvas build writes `dist/ofk-canvas/flow-ofk-build.json` with lock version, lock commit, source HEAD, file count, total bytes and built-at timestamp; the stamp ships under `dist/ofk-canvas`.
- **FR-004**: `verify-build.js` in require mode asserts the stamp exists/parses, its commit (and source HEAD/version) match the lock, `index.html` exists, every local `src`/`href` asset exists, and the canvas tree file count/bytes are non-trivial and match the stamp; the `vsce ls` listing contains `index.html`, the stamp and referenced JS/CSS assets. Dev mode keeps current checks and warns clearly when the canvas is absent/stale.
- **FR-005**: Release paths require the canvas: `build:release`, `build:release:no-test`, `package.js`, `package-release.js` (including `--prebuilt`), `release.mjs`, `run-release-gate.js`/`gate:release`, `vsix`, `vscode:prepublish` and `publish:*` cannot bypass it; env is set cross-platform; `fetch:ofk-canvas`/`scripts/fetch-ofk-canvas-src.js` clones/checks out the pinned commit into a gitignored target (or `OPENFLOWKIT_SRC`), is idempotent, refuses dirty/different checkouts and runs/prints `npm ci`.
- **FR-006**: With `FLOW_REQUIRE_OFK_CANVAS=1`, the Playwright `ofk-canvas` spec, E2E `openflow-canvas` spec and feature-tour canvas assertion FAIL instead of skip when `dist/ofk-canvas/index.html` is missing; dev keeps skipping/fallback. The gate's smoke levels include the canvas specs so a canvas-green gate is evidence.
- **FR-007**: Jest unit tests cover require vs dev decisions (missing checkout/vite, mismatch, unknown HEAD), stamp verification, referenced-asset checks, packaged-file checks and fetch decision logic using temp dirs/fixtures; no network or real checkout needed.
- **FR-008**: Catalogue metadata adds `ofk.canvas` (label "Insert OpenFlowKit canvas", group diagrams, blockMenu+slash+palette, keywords canvas/openflowkit/ofk), `d2.insert`, `dot.insert`, `drawio.insert` (diagrams group, CATALOG, required labels/keywords); `drawing.insert` becomes "Insert drawing (Excalidraw)" with drawing keyword; `mermaid.flowchart` gains `mermaid`; palette regenerated; search test proves the requested queries surface the right item near the top.
- **FR-009**: `ofk.canvas` runs a typed host round-trip: the note path travels in the message, the host prompts (default `diagram`), trims/strips typed suffixes/validates the name (no separators/illegal chars), re-prompts on collision with `<name>-2` instead of overwriting or silently opening, writes the empty canvas (existing zero-byte empty creation treated as empty by the canvas provider), replies with the note-relative path, opens the canvas with `vscode.openWith` and the existing view type; cancel creates/replies nothing; untitled/non-file notes warn and insert nothing; the palette `createOpenflowCanvasFile` command gets the same collision/validation rule.
- **FR-010**: The webview counterpart deletes the slash trigger range, posts the typed create message with a request id, and on the correlated reply inserts the `![name](./file.openflow.json)` embed (linkedContent node with the existing openflow document renderer syntax, fallback markdown) at the cursor; unknown/cancelled replies insert nothing.
- **FR-011**: `d2.insert`, `dot.insert` and `drawio.insert` insert valid starter fences with starter bodies; D2/DOT render through the cliDiagram extension; the Draw.io fence has no inline webview renderer in the current code (recorded as a fact-check discrepancy), so its valid Draw.io XML starter displays as a drawio code fence.
- **FR-012**: Catalogue/meta tests, command-registration/message-contract parity, host handler tests (create beside note, cancel, collision re-prompt, untitled warn, sanitisation), palette command tests, webview insert/command tests and guard unit tests are added following existing layers.
- **FR-013**: `flow-review` runs with a retained `review.md`, High/Medium findings are fixed; full `npm run gate` is green on the branch with canvas tests actually running under require mode; the branch is committed and pushed, with no merge/push to `develop`, no publish and no version bump until the finish token.
- **FR-014**: `package.json` `activationEvents` has an explicit `onCustomEditor:<viewType>` for every `contributes.customEditors` view type (plus `onLanguage:markdown`), a test asserts every custom editor view type matches and no orphan custom-editor event exists, and a clean-profile branch-VSIX check opening only the `.openflow.json` (no Markdown note) proves Flow activates via `onCustomEditor:flow.openflowCanvas` and renders the canvas.

## Clarifications

- None (unattended; decisions below).

## Acceptance criteria

- **AC-001** (FR-001): `specs/251-ofk-canvas-guards-slash-inserts/evidence/scope1-2902-canvas-check.md` records the 444 canvas entries / 16,719,293 bytes, resolved index assets, clean-profile install and rendered canvas screenshot.
- **AC-002** (FR-002): `ofkCanvasGuards.test.ts` covers every require/dev decision and the build script CLI dev skip / require failure.
- **AC-003** (FR-003): unit test verifies the stamp fields/counts (excluding the stamp itself) and real require build writes a matching stamp.
- **AC-004** (FR-004): unit tests cover missing/invalid/stale stamp, wrong lock commit/version/source HEAD, missing `index.html`, missing referenced assets, trivial/stale counts, packaged listing gaps; dev emits warnings and require fails.
- **AC-005** (FR-005): wiring test asserts release scripts contain the require flags/env and package/release sources set `FLOW_REQUIRE_OFK_CANVAS`; fetch decision tests cover clone/noop/install/refuse; fetch CLI no-op verified on the pinned checkout.
- **AC-006** (FR-006): three canvas specs reference `FLOW_REQUIRE_OFK_CANVAS`; gate log with require mode shows canvas specs running (not skipped).
- **AC-007** (FR-007): `ofkCanvasGuards.test.ts` passes with temp fixtures only.
- **AC-008** (FR-008): `editorCommandMeta.test.ts` passes required labels/groups and query ranking; `generate:command-palette` output committed; palette parity lint passes.
- **AC-009** (FR-009): `openflowCanvasCreateHandler.test.ts` and `openflowCanvasFileCreate.test.ts` cover create beside note, suffix strip/sanitisation, cancel, collision re-prompt/suggestion, untitled warning, invalid re-prompt and palette collision; `vscode.openWith` uses `flow.openflowCanvas`.
- **AC-010** (FR-010): `openflowCanvasInsert.test.ts` proves embed syntax parses back as the openflow linked content and reply inserts only for a pending request; `diagramInsertCommands.test.ts` and `slashRangeContract.test.ts` prove slash-range deletion before insert/host request, and no leftover `/canvas`, `/d2`, `/dot`, `/drawio` text on confirm or cancel/untitled outcomes.
- **AC-011** (FR-011): `diagramInsertCommands.test.ts` asserts D2/DOT/Draw.io starter fence content; Draw.io renderer limitation recorded in spec Decisions/evidence.
- **AC-012** (FR-012): all focused tests and existing affected suites pass; `lint:all` green.
- **AC-013** (FR-013): `specs/251-ofk-canvas-guards-slash-inserts/review.md` records the review and fixes; require-mode `npm run gate` passes on the branch HEAD; branch pushed; no develop merge/push/publish/version bump.
- **AC-014** (FR-014): `paletteManifest.test.ts` asserts every custom-editor view type has `onCustomEditor:<viewType>` and no orphan event; `evidence/scope1-branch-direct-open.md` records the fresh-profile branch-VSIX direct-open render and activation log line.

## Decisions

- **D1 Require-mode switch**: env `FLOW_REQUIRE_OFK_CANVAS=1` is the documented primary switch; `--require` is supported by `build-ofk-canvas.js` and `verify-build.js`; package release scripts call the `:release` variants with `--require` and package/release wrappers also set the env.
- **D2 Scope 1 fact-check and activation fix**: the retained 2902 VSIX matches the brief's numbers. In a fresh profile, opening only `.openflow.json` without any Markdown note open did not activate Flow because `activationEvents` had only `onLanguage:markdown`; the workbench showed raw JSON. Fixed on this branch (FR-014): explicit `onCustomEditor:<viewType>` events for all 12 custom editors; clean-profile branch-VSIX check opened only the `.openflow.json` with no Markdown note, the extension-host log shows activation via `onCustomEditor:flow.openflowCanvas`, and the canvas rendered (`evidence/scope1-branch-direct-open.md`). A cold CLI file-argument launch still opens the file before extension scan in this harness (same for `.md` custom editors); normal workspace/Explorer/Quick Open open activates and renders.
- **D3 Draw.io renderer discrepancy**: the brief says D2/DOT/Draw.io fences have renderers, but `diagramFormats.json`'s drawio entry is `kind: "external"` and no webview fence node/renderer exists (the webview renders `.drawio.svg` as an image and `.drawio` as text). `drawio.insert` still inserts a valid `<mxfile>` XML body in a ```drawio fence; no new renderer was invented.
- **D4 Empty canvas**: the existing palette command's zero-byte `new Uint8Array()` creation is what the canvas provider/Document and Playwright canvas accept as an empty document (verified by the existing provider tests, Playwright `openCanvas(page, "")`, and clean-profile sample); the new path reuses that helper.
- **D5 Search scoring**: keyword exact score (50) already surfaces the required keyword-only queries in the top 3; no scoring change needed. Test added for `canvas`, `openflowkit`, `ofk`, `d2`, `dot`, `graphviz`, `drawio`, `excalidraw`, `mermaid`.
- **D6 Slash range contract**: every slash-chosen command uses the normal command range deletion (`startCommandChain(editor, args)`), so selecting it removes the typed slash trigger before inserting/asking the host. For `ofk.canvas` the `/canvas` text is removed before the host round-trip; cancel, collision (cancelled) and untitled paths reply nothing and insert nothing, leaving no `/canvas` text. `ofk.canvas` is not in `IGNORES_RANGE`. Tests cover confirm and cancel for `ofk.canvas`/`d2`/`dot`/`drawio` (`slashRangeContract.test.ts`, `diagramInsertCommands.test.ts`).
- **D7 Untitled/non-file**: `documentPath` from the webview message is authoritative for the note location; host warns `Save this note before creating an OpenFlowKit canvas.` and inserts/creates nothing when it is empty/non-absolute or the open document is not a file.
- **D8 251 numbering**: spec started as scaffolded 248, moved to 249 because the unmerged flow-doctor lane owns 248, then moved to **251** on Sync chat's ruling (toolbar owns 249; comments lane owns 250; flow doctor 248; OFK 251). Historical commit messages keep the earlier numbers; all current docs/paths use 251 (`evidence/branch-number-check.md`).
- **D9 Review fixes**: `flow-review` round 1 (`review.md`) High/Medium fixed in `abafcfa` (parentheses names rejected + round-trip test, `.vscodeignore` tmp exclusion ordering, handler enforces `documentPath` matches the open note, Windows-safe fetch + `node_modules/vite` check, strict stat error handling + palette catch); re-review confirmed all High/Medium resolved. Low follow-ups fixed: palette prompt inside try, Windows reserved device names rejected, release-wiring assertions strengthened, `review.md` retained. Residuals recorded in `review.md`: collision stat→write TOCTOU window, `npm ci` in fetched tmp clone not executed (home checkout already installed), scope-1 direct-open activation observation (D2), drawio fence renderer gap (D3).

## Out of scope

- Fixing cold CLI file-argument startup ordering for custom editors (separate VS Code workbench scan timing; the activation events fix covers normal workspace open and is proven in `evidence/scope1-branch-direct-open.md`); adding a Draw.io fence renderer (D3); publishing, version bump, docs deploy, merging to `develop` before the finish token; changing unrelated palette/release behavior.

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?` — Jest unit tests (node temp fixtures) for guard/fetch/host/palette logic; Jest jsdom for webview registry/insert/commands; Playwright and E2E smoke for the real canvas bundle in require mode; build/verify CLI checks.
- Proof: `src/__tests__/architecture/ofkCanvasGuards.test.ts`, `src/__tests__/shared/editorCommandMeta.test.ts`, `src/__tests__/editor/handlers/openflowCanvasCreateHandler.test.ts`, `src/__tests__/editor/openflowCanvasFileCreate.test.ts`, `src/__tests__/webview/openflowCanvasInsert.test.ts`, `src/__tests__/webview/diagramInsertCommands.test.ts`; `npm run build:ofk-canvas:release`, `npm run verify-build:release`; require-mode `npm run gate`; focused `npx playwright test src/__tests__/playwright/ofk-canvas.spec.ts` and `npm run test:e2e -- openflow-canvas`.

## Files

| File | Role |
| --- | --- |
| `scripts/lib/ofkCanvasGuards.js` | Require-mode decisions, stamp, dist/package verification, fetch decision |
| `scripts/build-ofk-canvas.js`, `scripts/verify-build.js` | Require mode and build stamp wiring |
| `scripts/fetch-ofk-canvas-src.js`, `scripts/run-release-gate.js` | Pinned checkout fetch; release gate env runner |
| `scripts/package.js`, `scripts/package-release.js`, `scripts/release.mjs`, `package.json` | Release/package require-mode wiring and new scripts |
| `src/shared/ofkCanvasFile.ts`, `src/shared/messageTypes.ts`, `src/shared/ofkCommandMeta.ts`, `src/shared/editorCommandMeta.ts` | Name helpers, typed messages, catalogue metadata |
| `src/webview/core/{editorCommands,builtinCommands,extensionEventBus,extensionEventWiring}.ts`, `src/webview/features/{openflowCanvasInsert.ts,index.ts}` | Command bodies, embed insert, event/message wiring |
| `src/editor/openflowCanvasProvider.ts`, `src/editor/handlers/{openflowCanvasCreateHandler.ts,index.ts}` | Prompt/create/collision helpers and host handler |
| `src/__tests__/architecture/paletteManifest.test.ts` | Every custom-editor view type has a matching `onCustomEditor` activation event (FR-014) |
| `package.json`, `package.nls.json` | Activation events for all custom editors; regenerated command palette |
| Canvas specs and new/updated tests | Require-mode canvas guards and feature coverage |
| `specs/251-ofk-canvas-guards-slash-inserts/*` | Spec, plan, tasks, checklist, evidence, review |
