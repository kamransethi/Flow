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

## Round 5 re-check (`caf0e9f`)

- Forced-UPDATE Medium resolved: `src/editor/saveImage.ts` never sends an external UPDATE; live and recreated webviews update via `IMAGE_SAVED`/`IMAGE_ERROR` with the token fallback in `imageUploadPlugin.getUploadPos`.
- HTML/whitespace handling verified. No Blocker/High/Medium findings remain. Low residual: single-quoted `<img src='token'>` and duplicate token copies are not handled; the fallback test covers both `src` and `markdown-src`.

## Tests run

- Focused Jest: pending-image suites (`documentSyncHandlerApplyEdit`, `inMemoryFiles`, `pendingImagePlaceholder`, `imagePlaceholder`, `customImageStates`, `editorSyncFlush`, `imageHandlers`) 7 suites / 87 tests pass; earlier focused suites `mermaid-split-editor`, `htmlOutlineEditor`, `editorViewState`, `editorSync`, `settingsPanelHtml`, `settingsPanelLifecycle`, `adrCatalog` pass.
- Playwright: `mermaid-lazy-csp.spec.ts` both @smoke tests; full `test:playwright` at `fb44c54` 685 passed / 7 skipped; `test:playwright:smoke` passed in the final gate.
- E2E: `41-performance-p0.spec.ts` (3 @smoke tests); `test:e2e:smoke` passed in the final gate.
- Final gate on `caf0e9f`: build:debug, lint:all, Jest 863 passed suites / 9485 tests (2 skipped suites, 40 skipped tests), Playwright smoke 129.1 s, E2E smoke 203.6 s, visual 59.8 s; `test:visual` passed; full release `verify-build` passed (`eager JS 7,692,877 <= 7,700,000`).
- Acceptance evidence refreshed for specs 181, 184 and 215 and committed with the P0 changes. Full gate, release budget and handoff recorded in `specs/235-performance-lazy-loading/evidence/p0-verification.md` and the 2026-12-28 performance P0 handoff.

## Residual risk

- P0 eager-JS headroom is 7,123 bytes (`7,692,877 <= 7,700,000`); P1 host split remains required for the 6,000,000 B gate.
- Persisted history is capped at 50 events / 1.5 MB of snapshots; older history beyond that is not restored.
- Non-HTML-Outline read-mostly panels (Office/Settings/Graph/Home/Skills) are covered by provider-option tests, not live hide/show E2E; their reload paths rebuild from host state.
- Full Playwright and real-VS-Code heap/plain-tab measurements were captured on the build before the final pending-image review fixes; final release sizes were re-measured and the release budget passes.
