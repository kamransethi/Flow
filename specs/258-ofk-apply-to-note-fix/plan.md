# Implementation Plan: ofk-apply-to-note-fix

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-30

## Approach

1. Reproduce the defect in real VS Code E2E: `/canvas` in a saved note creates `diagram.openflow.json` and inserts the embed; opening the canvas beside the note keeps the note webview alive; adding a shape and clicking Apply previously saved nothing and left the tab dirty.
2. Add an in-memory linked-canvas session in `ofkFenceCanvas.ts` keyed by the canvas file URI; the create handler registers `{noteUri, canvasUri}` when it creates the canvas from a note. `applyCanvasToNote` writes the current canvas document to that diagram file via the open `OpenflowCanvasDocument` (and `workbench.action.files.save` to clear VS Code's custom-editor dirty state), falling back to `workspace.fs.writeFile` for unit/edge paths; fence-origin sessions keep the existing serialize + confirm + note edit path.
3. Open the canvas with `ViewColumn.Beside` so the note webview receives the embed reply.
4. In `openflowCanvasBridge.ts`, have Apply dispatch `pagehide` to trigger the canvas bundle's own save hook (flushing its 800ms changed debounce), then post `OFK_CANVAS_APPLY_TO_NOTE` on the next task. Set the top bar's `data-theme` at render time. Style the injected top bar with Flow's shared primary/secondary tokens, Inter-first font stack, 14px Phosphor Duotone `check` icon and shared button classes.
5. Cover with Jest unit tests and real VS Code E2E assertions + light/dark narrow/wide screenshots; run focused checks, flow-review, full gate; commit/push without merging to `develop`.

## Architecture and contracts

- Reuses the existing `OFK_CANVAS_APPLY_TO_NOTE` message and `flow.applyOpenflowCanvasToNote` command; no new message type or setting.
- Adds one host-side in-memory session registry (`ofkLinkedCanvasSessions`); no persistence or ADR needed.
- `ApplyDeps` gains an optional `saveCanvas` callback wired in `editorsActivator`; existing callers/tests with two deps still type-check.
- Canvas top bar remains host-built HTML/CSP (`buildOpenflowCanvasHtml`); only the injected CSS/markup/script change, with the existing nonce and escaping preserved.

## Files and layers

- Host: `src/editor/ofkFenceCanvas.ts`, `src/editor/handlers/openflowCanvasCreateHandler.ts`, `src/editor/openflowCanvasProvider.ts`, `src/features/activation/editors.ts`, `src/editor/openflowCanvasBridge.ts`, `src/editor/flowChromeColors.ts`, `src/editor/flowChromeColors.json` — Jest host tests + real VS Code E2E.
- Tests: `src/__tests__/editor/ofkFenceCanvas.test.ts`, `src/__tests__/editor/handlers/openflowCanvasCreateHandler.test.ts`, `src/__tests__/editor/openflowCanvasProvider.test.ts`, `src/__tests__/editor/openflowCanvasBridge.test.ts`, `src/__tests__/e2e/openflow-canvas.spec.ts`.
- Docs/harness: `specs/258-ofk-apply-to-note-fix/*`, `CHANGELOG.md`, `docs/site/03.diagrams/01.diagrams.md`, `harness/state/escaped-defects.json`.

## Risks and out of scope

- `pagehide` flush depends on the pinned OpenFlowKit canvas bundle's existing save hook; the bundle is pinned/stamped and the E2E covers immediate Apply after a shape.
- Linked session is in-memory for the session where `/canvas` created the canvas; opening a pre-existing `.openflow.json` directly without a note origin keeps the original warning (no implicit overwrite).
- No merge to `develop`, publish, version bump or `.env` reads; other canvas behavior and third-party canvas internals stay untouched.
