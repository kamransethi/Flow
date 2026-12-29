# Spec 235 Phase 1 P0 verification

**Date**: 2026-12-28
**Status**: Phase 1 P0 implemented and verified; P1/P2 remain planned.
**Owner approval**: Kamran, 2026-12-28 17:38 EST - G1-G4 approved; G2 requires persisted undo/redo history before Markdown retain-off.
**Machine**: Windows 11, AMD Ryzen 5 5600X, 32 GB RAM, Node v24.12.0, VS Code 1.151.1, extension v2026.12.2701. Single-run release measurements; see [p0-measurements.json](p0-measurements.json).

## Release measurements (before -> after P0)

| Item | Before P0 (spike, 2026-12-28) | After P0 (release) | Change |
| --- | ---: | ---: | --- |
| `dist/extension.js` | 3,074,252 B | 3,076,133 B | +1,881 B |
| `dist/webview.js` | 4,610,766 B | 4,616,744 B | +5,978 B |
| `dist/mermaid.min.js` | 5,494,801 B eager on every tab | 5,494,801 B on-demand asset | removed from eager |
| Plain Markdown tab JS (real VS Code release) | 10,105,567 B (webview + Mermaid) | **4,616,744 B** final (webview.js only; live capture 4,615,704 B before pending-image fixes) | **-5,488,823 B (-54.3%)** |
| Eager JS total (`extension.js` + `webview.js`; Mermaid no longer eager) | 13,179,819 B (with Mermaid) / 7,685,018 B projection | **7,692,877 B** | **-5,486,942 B vs before**; under P0 gate 7,700,000 B by 7,123 B (P1 hard gate 6,000,000 B) |
| `dist/webview.css` | 451,284 B | 451,284 B | unchanged |

Final release `node scripts/verify-build.js` passed all critical-feature, asset, budget checks and printed:

```text
✓ eager JS 7692877 bytes <= 7700000 (P0 ratchet; P1 hard gate 6000000)
```

### Plain-tab real VS Code evidence

- Loaded script resources in a live plain Markdown webview: only `dist/webview.js?v=2026.12.2701-2026-12-28T23%3A12%3A58.079Z` (4,615,704 decoded bytes); no `mermaid.min.js` request, `window.mermaid` undefined, `window.FLOW_MERMAID_URI` points at `dist/mermaid.min.js`.
- Opening 10 tabs in the same VS Code session used the identical `webview.js` and `webview.css` `?v=` token (`2026.12.2701-2026-12-28T23%3A12%3A58.079Z`); host HTML no longer calls `Date.now()`. The spike's cache prototype proved a stable URL makes the second load issue 0 asset requests (213 ms vs 509 ms) while `?v=Date.now()` re-fetched both each load; P0's HTML uses the stable build-versioned token measured there.
- Mermaid note (`sample`/created fence) and linked `.mmd` note loaded `mermaid.min.js` and rendered SVG in real VS Code; dynamically adding a Mermaid fence to an already-open plain note (file revert/update) loaded Mermaid on demand and rendered SVG (CSP nonce injection, no script preload).

### Heap with retainContextWhenHidden off (release, real VS Code)

| Open Markdown tabs | Live editor webviews | Renderer heap used | Tab process working set | Extension host working set |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 1 | 18.2 MB | 644,156 KB | 331,252 KB |
| 10 | **1** | 107.6 MB | 863,220 KB | 261,528 KB |

Hidden Markdown webviews are destroyed (1 live frame at 10 tabs vs 10 with retain ON in the spike). The spike's retain-ON vs retain-OFF comparison on the same vault measured 1,339,272 KB vs 1,160,812 KB Tab working set and 233.9 MB vs 184.1 MB renderer heap at x10; this release run confirms frame destruction and lower single-run memory (18.2 -> 107.6 MB heap across 10 opened notes).

## Functional evidence (real VS Code E2E + unit)

- `src/__tests__/e2e/41-performance-p0.spec.ts` (both tests tagged `@smoke`):
  - plain Markdown tab loads no Mermaid, renders a dynamically added Mermaid fence on demand, and Mermaid-fence / linked-`.mmd` notes load Mermaid and render SVG.
  - Markdown retain-off: hide via `other.md` leaves 1 live editor webview; reopening restores scroll (1400 px, within 5 px), exact selected marker text, dirty tab flag with disk unchanged, and two-step undo plus two-step redo across webview recreation; a pending debounced edit typed 50 ms before hiding (`RAPID`) flushes on blur/visibility/pagehide and survives the recreate.
- Unit/Jest:
  - `mermaidDetection.test.ts` (fences, linked `.mmd`, plain prose/code false positives),
  - `markdownEditorLazyMermaid.test.ts` (no Mermaid tag for plain note; Mermaid tag + nonce for fence/linked; stable build token across tabs, changes with version),
  - `assetVersion.test.ts`,
  - `mermaidLoader.test.ts` (single load promise, nonce copy, retry after error),
  - `editorViewState.test.ts` (two-step undo/redo restore across fresh editor, pending redo branch, selection restore, history reset on non-history reload, invalid snapshot fallback),
  - `bundleBudgets.test.ts` (eager sum excludes on-demand Mermaid, pass/fail one byte over, P0 7.7 MB / P1 6 MB constants, verify-build enforcement),
  - provider retain options: `officeCustomEditor.test.ts`, `flowHome.test.ts`, `flowPanel.test.ts`, `htmlOutlineEditor.test.ts`, `settingsPanelLifecycle.test.ts`, `skillsLibraryPanel.test.ts`; keep-surfaces (`pdfCustomEditor.test.ts`, `xlsxCustomEditor.test.ts`) remain `retainContextWhenHidden: true`.
- `mermaidSingleInstance.test.ts` remains green with the live global proxy shim; `mermaid-split-editor.test.ts` and the other Mermaid card suites remain green after lazy init.
- `src/__tests__/playwright/mermaid-lazy-csp.spec.ts` (`@smoke`): real Chromium injects `dist/mermaid.min.js` on request under a strict `script-src 'nonce-...'` CSP, renders SVG with zero CSP violations, and a stable `?v=build` URL is served from cache on reload (1 server asset request) while timestamped URLs refetch (3 total).
- Review follow-ups covered: HTML Outline re-sends its preview page to a recreated webview on READY; pending images serialize a small `flow-pending-image:<id>` token instead of base64, show their base64 preview while uploading, and the host `saveImage.ts` replaces the token with the final relative path in the TextDocument when `SAVE_IMAGE` completes, records the result in `DocumentSync` so late hide-time edits and reopened tabs reconcile, wraps whitespace paths in `<...>` (raw inside HTML `src`), removes tokens for failed uploads, and lets the live/reopened webview update via `IMAGE_SAVED`/`IMAGE_ERROR` with a token fallback in `imageUploadPlugin.getUploadPos` (`pendingImagePlaceholder.test.ts`, `customImageStates.test.ts`, `imagePlaceholder.test.ts`, `inMemoryFiles.test.ts`, `documentSyncHandlerApplyEdit.test.ts`); `editorSyncFlush.test.ts` proves a pending image save does not drop a hide-time edit; `editorViewState.test.ts` proves stale history is discarded when the document fingerprint changed while hidden (heading id random values excluded); `SettingsPanel` uses the same build token instead of `Date.now()`.

## Implementation notes

- Mermaid: `MarkdownEditorProvider` emits the Mermaid `<script nonce>` only when `noteNeedsMermaid(document)` is true and always exposes `window.FLOW_MERMAID_URI`; `mermaid.ts` no longer initializes at module load, awaits `ensureMermaid()` before parse/render/export, and a proxy shim reads `globalThis.mermaid` at call time. Later requests inject with the existing page nonce.
- Asset token: `webviewAssetVersion(version, buildDate)` uses the extension package version plus `__BUILD_DATE__` (defined in `build-extension.js`); HTML uses one token for `webview.js` and `webview.css`.
- Retain/state: `MarkdownEditorProvider`, HTML outline, Office viewer, Settings, Home, Skills, and Graph panels set retain false; PDF, drawing, spreadsheet/Sheets, modelers, OFK canvas/OFK file keep retain true. `setupEditorViewPersistence` restores persisted history (document + selection snapshots replayed through `EditorState`/`closeHistory`, then undo to rebuild the redo branch), selection and scroll; `createEditorHistoryTracker` records snapshots at native undo-depth changes, capped at 50 events / 1.5 MB JSON; persisted history carries a document fingerprint (heading parse-generated ids excluded) and is discarded if the document changed while hidden; `setMarkdownContentWithoutHistory` clears persisted history; `flushPendingEdit` drains the 300 ms debounce on blur/visibility/pagehide, forcing the current document even while an image save is pending. While pending, an image carries `markdown-src = flow-pending-image:<placeholderId>` (base64 preview shown in the DOM only); `DocumentSync` remembers each upload result, replaces that token with the saved relative path (whitespace paths in `<...>`), and removes it on failure; the webview resolves a recreated token-only node through `IMAGE_SAVED`/`IMAGE_ERROR` without a forced UPDATE. HTML Outline resets its preview signature on each webview READY so a recreated hidden panel loads its preview again.
- Eager budget: `EAGER_JS_BUDGET` 7,700,000 (P0), `EAGER_JS_P1_HARD_BUDGET` 6,000,000 (P1), `EAGER_JS_BUNDLES` `extension.js` + `webview.js`; verify-build enforces the P0 gate.

## Residuals

- The P0 budget headroom is only 7,123 bytes; P1's host split (Phase 2) is required before the 6,000,000 B hard gate.
- Persisted undo/redo keeps at most 50 events / 1.5 MB of document snapshots; huge documents or older history beyond the cap restore without the oldest snapshots (current document always comes from the TextDocument).
- Real undo grouping after reload is replay-based (one event per persisted snapshot); selection restoration was verified for a keyboard marker selection and scroll via `window.scrollY`; read-mostly non-Markdown panels are covered by provider-option tests, not live hide/show runs.
- Dynamic Mermaid insertion was verified through an external file revert updating an open note (real webview lazy loader); first-diagram loading latency was not re-benchmarked beyond the E2E visibility wait.
- `flow-review` rounds 1-5 completed (no open Blocker/High/Medium findings; see `review.md`); full `npm run gate` passed on `caf0e9f` (build:debug, lint:all, Jest 863 passed suites / 9485 tests with 2 skipped suites / 40 skipped tests, Playwright smoke, E2E smoke, visual) and the final docs commit is gated by `feature:finish`; no publish/release or P1/P2 work in this phase.
