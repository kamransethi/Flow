# Implementation Plan: ux-copy-cleanup

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-21

## Approach

- Delete copied spec/mockup labels and dead controls at their source instead of
  hiding them with CSS. Reuse existing Flow primitives (`PanelShell`,
  `createButton`/`createIconButton`, `createFlowStatusbar`, `openMenu` for the
  zoom menu only).
- PDF gets the same small non-modal find popover pattern Office already uses:
  a Find toggle in the `PanelShell` primary slot and a positioned popup in the
  main area with input, match count, previous/next and close. Local styles go
  in `pdf-panel.css`; phase-2 unifies the component later.
- PDF panel title derives from `PdfViewerConfig.title` (file name) like the
  Office panels do; no cross-panel import.
- Presenter/overview trim removes the redundant badge/tag/footer/hint and
  their dead `presentation.css` rules; the unrelated Markdown acceptance row
  is re-verified because it hashes that file.
- Text-diagram split editor keeps its render pipeline; it only hides the
  status pill until `setSourceState` runs, uses `config.label` for the tab and
  renames the primary action.
- Update the Word/PPT acceptance rows to the new chrome, recapture their
  screenshots through `FLOW_ACCEPTANCE_CAPTURE=1`, and re-run
  `acceptance:verify` so surface hashes and evidence are current.

## Architecture and contracts

- No message types, payloads, settings, storage or host APIs change.
- `OpenflowCanvasChrome` loses its unused `subtitle` field (internal editor
  HTML builder only).
- `OfficeChrome` loses `readOnlyButton`, `searchButton`, `infoButton` and
  `statusMeta` fields; its remaining fields keep their contract.
- `PdfViewerApp` keeps `dispatchFind` / pdf.js event wiring; find controls move
  from the header into the popup, and `#search=` opens the popup.
- No new directories, dependencies or shared abstractions.

## Files and layers

- Host editor bridge: `src/editor/openflowCanvasBridge.ts`,
  `src/editor/openflowCanvasProvider.ts` + `openflowCanvasBridge.test.ts`.
- Webview chrome: `src/webview/office-panel/officeChrome.ts`,
  `officeViewerApp.ts`, `officePresentation.ts`, `office-panel.css`,
  `src/webview/chrome/editorTitlebar.ts`, `src/webview/utils/presentationOverlay.ts`,
  `src/webview/pdf-panel/pdfViewerApp.ts`, `pdf-panel.css`.
- Webview panels/extensions: `SpreadsheetApp.tsx`, `ExcalidrawApp.tsx`,
  `textDiagramCard.ts`.
- Tests: Jest jsdom suites above plus Playwright
  `office-panel.spec.ts`, `pdf-panel.spec.ts`; acceptance evidence under
  `specs/181-visual-uplift/acceptance/` and `specs/001-themes/acceptance/`.
- Docs/spec: `specs/195-ux-copy-cleanup/*` and
  `specs/181-visual-uplift/acceptance/visual-uplift.md`.

## Risks and out of scope

- The Word/PPT acceptance rows are marked complete and hash
  `officeChrome.ts`/`officeViewerApp.ts`/CSS; they must be re-verified with
  fresh screenshots in the same change or `lint:acceptance` fails.
- Tests that pin the removed labels must be updated; the office Playwright
  capture test (`FLOW_ACCEPTANCE_CAPTURE=1`) refreshes the acceptance images.
- Removing the PDF header find field changes the narrow-header layout test;
  the popup must stay usable at 300px width.
- Phase-2 shell work, editable notes, notification center and real dirty state
  stay out of scope. A static `Saved`/`Local changes` cue is removed rather
  than replaced in this pass.
