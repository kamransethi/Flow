# Flow review - spec 235 Phase 1 P0

**Scope**: `git diff 494e804..1553d1c` (implementation) and follow-up `1553d1c..fb44c54` (review fixes), worktree `spec-235-p0`.
**Reviewer**: fresh bounded flow-review subagent (session `ses_d410eaf9dffeX9OJeulcn0pkNM`), report only, no edits.
**Files inspected by reviewer**: full diff plus connected `MarkdownEditorProvider`, `webviewShell`, `mermaid` extension/loader, `editorViewState`, `editorSync`, `htmlOutlineEditor` and tests.

## Findings (round 1)

1. **High - `src/editor/htmlOutlineEditor.ts` (dispatch, READY and preview send)**: `sentSignature` survived webview destruction; with retain off a recreated Outline webview received `HTML_OUTLINE_LOAD` without `previewHtml`, leaving the preview blank.
   - **Resolution**: reset `sentSignature = null` on `HTML_OUTLINE_READY` in `dispatch`; added unit test (`htmlOutlineEditor.test.ts` recreated-webview READY) and real VS Code E2E test `@smoke HTML Outline retain-off re-sends its preview to a recreated webview`.
2. **High - `src/webview/core/editorSync.ts` (`sendPendingEdit`, `flushPendingEdit`)**: hiding while an image save was pending rescheduled the edit by 300 ms; retain-off destroyed the webview and could lose the edit.
   - **Resolution**: `sendPendingEdit(force)` sends the current document on flush even when `hasPendingImageSaves()`; normal debounce still defers. Added `editorSyncFlush.test.ts` covering both normal flush and pending-image flush.
3. **Medium - `src/webview/core/editorViewState.ts` (history tracking and fingerprint)**: persisted undo/redo snapshots could restore against a document changed externally while hidden; the doc equality check was tautological.
   - **Resolution**: persisted `docFingerprint` (canonical node JSON with generated heading `id`/`data-toc-id` excluded, double-hash + length) on each view-state write; `setupEditorViewPersistence` discards history and selection restore when the current document fingerprint differs. Added fingerprint stability/mismatch tests through `setupEditorViewPersistence`.
4. **Medium - tests/spec claims**: no browser CSP/relay or cache-reuse proof; read-mostly HTML Outline only option-tested; T012/checklist claimed gate/flow-review done early.
   - **Resolution**: added `src/__tests__/playwright/mermaid-lazy-csp.spec.ts` (`@smoke`: strict nonce CSP relay injection + render with 0 violations; stable URL cached on reload, timestamped URLs refetch); added HTML Outline live hide/show E2E; checked T012/checklist only at the final commit after review + gate are run.
5. **Low - `src/editor/SettingsPanel.ts:166`**: leftover `String(Date.now())` asset version.
   - **Resolution**: Settings uses `webviewAssetVersion(context.extension?.packageJSON?.version)`; `settingsPanelHtml.test.ts` asserts build token, not timestamp.

## Round 2 re-review (`1553d1c..fb44c54`)

- Prior 1 (HTML Outline preview) resolved (READY reset + unit + live hide/show E2E).
- Prior 2 (pending image flush) **still open**: forced flush serialized the pending image node's full base64 `src` into `TextDocument` because `markdown-src` was absent; reviewer flagged it High again with `file:line` at `editorSync.ts:325-337`, `dragDrop.ts:1074-1085`, `customImage.ts:603-641`.
- Prior 3 (stale history fingerprint) resolved; low residual noted for other generated attrs (`uid`/`blockId`/`data-id`) not currently used.
- Prior 4 mostly resolved; low residual: browser CSP test is synthetic and skips without dist; gate/flow-review claims still pending at that commit.
- Prior 5 (Settings token) resolved.

## Round 3 fix (`fb44c54..c4ac2aa`)

Pending-image completion moved to a **small placeholder token**: `src/shared/pendingImage.ts` defines `flow-pending-image:<id>`; `dragDrop.ts` inserts it as `markdown-src` (the image card keeps displaying base64 while pending); `customImage.ts` uses `src` only for pending node-view display; `src/editor/saveImage.ts` (extracted from `imageHandlers.ts` to respect line/raw-post baselines) replaces the token with the final relative path in the TextDocument through `DocumentSync` when `SAVE_IMAGE` completes. Tests: `pendingImagePlaceholder.test.ts` proves serialization is the token and never base64; `customImageStates.test.ts` proves the pending DOM preview stays base64; `inMemoryFiles.test.ts` proves host replacement of the token.

Round 3 re-review: main path resolved (no Blocker/High). Medium requested lifecycle hardening: SAVE_IMAGE finishing before a hide-time EDIT applies the token, reopening the webview before the save finishes, failed uploads leaving a token, and whitespace path escaping.

## Round 4 fixes (`c4ac2aa..HEAD`)

- `src/shared/pendingImage.ts`: whitespace destinations wrapped in `<...>` (matching `customImage.ts`), plus `removePendingImagePlaceholder`.
- `src/editor/handlers/documentSyncHandler.ts`: `DocumentSync.recordPendingImageResult(id, finalSrc | null)` and `applyEdit` reconciliation before diffing, so any edit containing a resolved token (late hide flush, reopened tab) gets the final path or drops a failed upload.
- `src/editor/saveImage.ts`: success records the result before replacing the persisted token; both failure paths call `failPendingImage` (record null, remove persisted token). No forced UPDATE is sent to the live webview (round 4 Medium: that would clear undo history or raise a conflict); the live/reopened webview updates through `IMAGE_SAVED`/`IMAGE_ERROR`, with `getUploadPos` in `imageUploadPlugin.ts` falling back to the persisted token for a recreated webview.
- `src/shared/pendingImage.ts`: whitespace destinations wrapped in `<...>` for Markdown, raw path inside HTML `src="..."`, plus `<img>` token removal for resized pending images.
- Tests: `documentSyncHandlerApplyEdit.test.ts` (late completion with whitespace escaping, failed token removal, unknown token untouched), `pendingImagePlaceholder.test.ts` (whitespace, HTML src, removal), `imagePlaceholder.test.ts` (token-only fallback), `inMemoryFiles.test.ts` (record + replacement; failed upload cleanup).

## Tests run

- Focused Jest: `mermaid-split-editor`, `htmlOutlineEditor`, `editorViewState`, `editorSyncFlush`, `editorSync`, `settingsPanelHtml`, `settingsPanelLifecycle`, `adrCatalog` (pass).
- Playwright browser: `mermaid-lazy-csp.spec.ts` (both @smoke tests pass); `embed-card` + `visual` mermaid colour-scheme tests pass; `test:playwright:smoke` 193 passed / 1 skipped.
- E2E: `41-performance-p0.spec.ts` (3 @smoke tests, last HTML Outline fix re-run pass).
- Full gate and cost/handoff evidence recorded in the final session handoff.

## Residual risk

- P0 eager-JS headroom is 9,471 bytes (`7,690,529 <= 7,700,000`); P1 host split remains required for the 6,000,000 B gate.
- Persisted history is capped at 50 events / 1.5 MB of snapshots; older history beyond that is not restored.
- Non-HTML-Outline read-mostly panels (Office/Settings/Graph/Home/Skills) are covered by provider-option tests, not live hide/show E2E; their reload paths rebuild from host state.
