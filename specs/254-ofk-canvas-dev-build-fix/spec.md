# Feature Specification: ofk-canvas-dev-build-fix

**Spec**: `254-ofk-canvas-dev-build-fix`
**Mockup**: `(manual)`
**Created**: 2026-12-29
**Status**: Implemented (2026-12-29)
**Workflow**: spec-kit
**Surfaces**: VS Code custom editor `flow.openflowCanvas` (direct open of `*.openflow.json`), slash/block/palette `ofk.canvas` in a Flow note, palette command `flow.newOpenflowCanvas`, dev build `npm run build:debug` (F5 preLaunchTask)
**Default state**: clean profile / dev-host (F5) build from a canonical clone with no prior `dist/ofk-canvas`, no `OPENFLOWKIT_SRC` set, default settings
**Visual evidence**: clean-profile Electron screenshots on MacBook and APPSERV: slash `/canvas` creates + opens the canvas, direct open of an existing `.openflow.json` renders the canvas (not the text/JSON editor); screenshots viewed by Pepper before hand-test
**Distinct from**: the JSON text editor fallback and the spec 251 release require-mode guards (VSIX packaging); this spec covers the dev-host/default build journey spec 251 left silently broken

## Understanding

- **Goal**: Kamran's Mac hand-test (2026-12-29 ~15:26 EST) showed "OpenFlowKit canvas is not available in this build" and slash `/canvas` opened a JSON error, although the RC 2026.12.2902 VSIX contains 445 `dist/ofk-canvas` entries and passed clean-profile direct-open. Make the journey he actually uses work, and make a canvas-less build impossible to produce silently.
- **Scope**: root-cause fix in build guards + canvas creation; Mac dev clone unblocked (pinned OFK fetch + bundle build); tests; visual proof Mac/APPSERV; serial finish. No publish (launch held).
- **Assumptions / exclusions**: SHITBOX has no SSH/shell (GUI-only, in active use) so no scripted Windows screenshot; Windows proof remains owed. No version bump, no publish, no posting.
- **Confirmed paraphrase**: "Fix Flow Mac hand-test: OFK canvas 'not available in this build' incl slash /canvas opens json error, despite spec251 guards and RC2902 canvas 445 entries, Mac visual pass earlier direct-open. Investigate installed RC on Mac vs VSIX, activation/custom editor, canvas bundle path, slash create/open flow, error exact. Fix root cause, tests, visual Electron Mac/APPSERV/SHITBOX screenshot proof canvas opens via slash and direct. Serial finish, full gate, merge/push. Launch held no publish."

## Root cause (verified 2026-12-29, MacBook)

1. **The RC VSIX was never installed in Kamran's real VS Code profile.** `~/.vscode/extensions/` contains no `kamransethi.gpt-ai-markdown-editor` (extensions.json lists 12 other extensions). The hand-test ran the **dev-host build** (`--extensionDevelopmentPath=~/Documents/GitHub/Flow`, package version 2026.12.2701 at develop `7d87300`), not the RC. The clean-profile visual pass installed the VSIX into a throwaway profile, so it never exercised his real entry surface — the spec 250 validation-loop escape class again.
2. **The dev clone has no canvas bundle**: `~/Documents/GitHub/Flow/dist/ofk-canvas/` does not exist, and neither OFK source location exists on the Mac (the fetched-source folder under the clone, `~/Documents/GitHub/GitHub.com/openflowkit`). `build:debug` (the F5 preLaunchTask) runs `build:ofk-canvas` in dev mode, which **skips with exit 0** when the source is missing (spec 251 only made release paths require it). So F5 builds green with no canvas, forever, on any machine without the checkout.
3. **Exact error**: `~/Library/Application Support/Code/logs/20261229T090157/window7/exthost/output_logging_20261229T152250/1-Flow.log` 15:26:31 and 15:26:35: `openflow-canvas Canvas bundle missing: Error: ENOENT: no such file or directory, open '/Users/kamran/Documents/GitHub/Flow/dist/ofk-canvas/index.html'`. Provider then warns `OPENFLOW_CANVAS_UNAVAILABLE` once and falls back to the default (JSON text) editor.
4. **Slash made it worse**: `/canvas` at 15:26 created `diagram.openflow.json` as a **0-byte file** (`writeEmptyOpenflowCanvasFile` writes `new Uint8Array()`), inserted the embed, and opened it; bundle missing → JSON text editor → empty file is invalid JSON ("End of file expected" class error). Creation never checks bundle availability, and a blank file is only valid inside the canvas adapter (`interpretText`: blank = new document).
5. Contributing: `AGENTS.md` names the Mac canonical clone `/Users/kamran/Flow`, which does not exist; the real canonical clone is `/Users/kamran/Documents/GitHub/Flow`.

## Approaches considered

- **Option 1**: Only install the RC VSIX into the real Mac profile. Rejected: leaves the dev-host journey (how Kamran hand-tests) silently broken, and an installed copy beside the dev host risks duplicate-registration confusion.
- **Option 2**: Auto-fetch OFK source inside every dev build. Rejected: network + `npm ci` inside `build:debug`/gate is surprising and slow; the pinned fetch script already exists as an explicit step.
- **Chosen**: (a) dev build fails loudly with the exact fix when it would produce no canvas (existing bundle or explicit `FLOW_SKIP_OFK_CANVAS=1` still skips); source resolution also finds the canonical clone's fetched checkout and a sibling `openflowkit` checkout so worktree gates build the real canvas; (b) canvas creation checks bundle availability before prompting/creating and warns actionably, creating nothing; (c) new canvas files contain a valid canonical empty OpenFlowKit document (JSON), never 0 bytes; (d) unavailable message names the fix; (e) Mac clone fetched + built so F5 works now; (f) AGENTS.md canonical path corrected.

## Problem

A green dev build can contain no OpenFlowKit canvas; the failure only appears at hand-test time as a dead-end warning, and slash `/canvas` additionally creates an invalid-JSON file and an embed pointing at it.

## User scenarios

- As Kamran hand-testing on the Mac via F5, I want `/canvas` and direct open to render the canvas so that the feature I approved in spec 251 actually works in my build.
- As a developer on a fresh clone/worktree, I want the build to either include the canvas or stop with the one command that fixes it, never silently omit it.
- As a user in a build without the bundle, I want slash/palette creation to refuse cleanly (nothing created, nothing inserted) with an actionable message instead of a broken JSON file.

## Requirements

- **FR-001**: `build:ofk-canvas` in dev mode fails (non-zero, actionable message naming `npm run fetch:ofk-canvas` / `OPENFLOWKIT_SRC` / `FLOW_SKIP_OFK_CANVAS=1`) when the OFK source or its `node_modules` is missing AND no existing `dist/ofk-canvas/index.html` bundle is present. With an existing bundle it skips with a stale-bundle warning; with `FLOW_SKIP_OFK_CANVAS=1` it skips explicitly. Release require-mode behaviour (spec 251) is unchanged.
- **FR-002**: Canvas source resolution order: `OPENFLOWKIT_SRC`, `<root>` fetched-source folder, main-checkout fetched-source folder (worktrees share the canonical fetch), sibling `openflowkit` of the root or main checkout, then the home default. First existing candidate wins.
- **FR-003**: Slash/block/palette `ofk.canvas` and palette `flow.newOpenflowCanvas` check bundle availability before prompting; when unavailable they warn actionably and create/insert/open nothing.
- **FR-004**: A newly created canvas file contains a valid canonical empty OpenFlowKit document (`format: "openflowkit.scene"`, `schemaVersion: 1`, one empty page, name = chosen canvas name) as pretty JSON with trailing newline — parseable by the canvas adapter and by the JSON editor. Blank legacy files still open as a new document in the canvas.
- **FR-005**: The missing-bundle warning names the fix (fetch + rebuild for dev builds; reinstall for packaged builds) instead of only "not available in this build".
- **FR-006**: `AGENTS.md` names the real Mac canonical clone path.

## Clarifications

- None. Publish/version decisions remain Kamran's; launch held.

## Acceptance criteria

- **AC-001** (FR-001, FR-002) Journey: from a canonical clone/worktree at default state (no `OPENFLOWKIT_SRC`), `npm run build:debug` either builds `dist/ofk-canvas` or exits non-zero naming the fetch command; it never exits 0 with no bundle and no explicit skip. Verified by guard unit tests + real build runs on APPSERV (sibling source) and Mac (fetched source).
- **AC-002** (FR-003, FR-004) Journey: in a Flow note, slash `/canvas` → name prompt → file created beside the note containing valid JSON (not 0 bytes), embed inserted, canvas editor opens and renders. Verified by handler/provider unit tests + clean-profile Electron screenshots (Mac + APPSERV) viewed by Pepper.
- **AC-003** (FR-003, FR-005): with the bundle absent, slash/palette creation warns actionably and creates/inserts/opens nothing; direct open warns actionably once and falls back to text. Verified by unit tests.
- **AC-004** (FR-004): direct open of an existing valid `.openflow.json` renders the canvas editor (toolbar/shapes), not JSON text. Verified by clean-profile Electron screenshots (Mac + APPSERV).
- **AC-005** (FR-006): `AGENTS.md` Mac canonical path matches the real clone.
- **AC-006** (FR-001): full gate green on the branch and on the merged tree; serial finish merges to `develop`, pushes, verifies 0/0; Mac canonical clone synced and its dev bundle built; no publish.

## Out of scope

- Publishing/releasing, version bump, installing the VSIX into Kamran's real profile (his call; dev host is his hand-test surface), SHITBOX scripted GUI proof (no shell access), canvas feature changes, auto-fetch inside builds.

## Testing

- Layer: Jest unit (guards, provider, create handler) + clean-profile Electron visual (Mac/APPSERV) per `harness/docs/TESTING.md`.
- Proof: `npx jest src/__tests__/architecture/ofkCanvasGuards.test.ts src/__tests__/editor/openflowCanvasProvider.test.ts src/__tests__/editor/handlers/openflowCanvasCreateHandler.test.ts`; real `build:ofk-canvas` runs; Electron driver screenshots for AC-002/AC-004.
- `npm run gate` (branch + merged tree via `feature:finish`).

## Files

| File | Role |
| --- | --- |
| `scripts/lib/ofkCanvasGuards.js` | FR-001/FR-002 decision + resolution logic |
| `scripts/build-ofk-canvas.js` | wire candidates/existing-bundle/skip into the build |
| `src/editor/openflowCanvasProvider.ts` | FR-003/FR-004/FR-005 |
| `src/__tests__/architecture/ofkCanvasGuards.test.ts` | AC-001 |
| `src/__tests__/editor/openflowCanvasProvider.test.ts` | AC-002/AC-003/AC-004 |
| `src/__tests__/editor/handlers/openflowCanvasCreateHandler.test.ts` | AC-002/AC-003 |
| `AGENTS.md` | FR-006 |
| `CHANGELOG.md` | Unreleased Fixed entry |
