# Frame acceptance — diagram-save-treatment

Spec: specs/281-diagram-save-treatment/spec.md
Mockup: (manual)
Manifest: specs/281-diagram-save-treatment/acceptance/diagram-save-treatment.frames.json
Created: 2027-01-02

| Frame / menu | Owning production surface | Concrete change | Test / check | Fresh screenshot | Status |
| --- | --- | --- | --- | --- | --- |
| BPMN file save toolbar | `src/webview/components/ModelerPanel.tsx`, `src/editor/modelerPanel.ts`, `src/shared/payloads/modelerPayloads.ts` | BPMN file mode gains the shared header Save action, Saved/Unsaved status tag, Cmd/Ctrl+S and explicit host save with failure Retry | `npx playwright test src/__tests__/playwright/bpmn-panel.spec.ts` | `specs/281-diagram-save-treatment/acceptance/diagram-save-treatment/bpmn-file-save-toolbar.png` | complete |
| DMN file save toolbar | `src/webview/components/ModelerPanel.tsx`, `src/editor/modelerPanel.ts`, `src/shared/payloads/modelerPayloads.ts` | DMN file mode gains the shared header Save action, Saved/Unsaved status tag, Cmd/Ctrl+S and explicit host save with failure Retry | `npx playwright test src/__tests__/playwright/dmn-panel.spec.ts` | `specs/281-diagram-save-treatment/acceptance/diagram-save-treatment/dmn-file-save-toolbar.png` | complete |
| Form file save toolbar | `src/webview/components/ModelerPanel.tsx`, `src/editor/modelerPanel.ts`, `src/shared/payloads/modelerPayloads.ts` | Form file mode gains the shared header Save action, Saved/Unsaved status tag, Cmd/Ctrl+S and explicit host save with failure Retry | `npx playwright test src/__tests__/playwright/form-panel.spec.ts` | `specs/281-diagram-save-treatment/acceptance/diagram-save-treatment/form-file-save-toolbar.png` | complete |
| OpenFlowKit canvas save status | `src/editor/openflowCanvasBridge.ts`, `src/editor/openflowCanvasChrome.ts`, `src/editor/openflowCanvasProvider.ts`, `src/shared/payloads/ofkCanvasPayloads.ts` | Canvas top bar status pill shows Saved/Unsaved/Saving.../Save failed with ok/error save results and disabled Save while saving | `npx playwright test src/__tests__/playwright/ofk-canvas-chrome.spec.ts` | `specs/281-diagram-save-treatment/acceptance/diagram-save-treatment/openflowkit-canvas-save-status.png` | complete |

## Required items

### BPMN file save toolbar

- [x] Header shows a `Saved` status tag next to the title in file mode.
- [x] Header actions show a primary `Save` button that is disabled while the file is clean.
- [x] Editing a BPMN task changes the tag to `Unsaved`, enables Save and shows `Saving…` after clicking Save.
- [x] A successful host save returns the tag to `Saved`; a failed save keeps `Unsaved` and shows an InlineError with Retry.

### DMN file save toolbar

- [x] Header shows a `Saved` status tag next to the title in file mode.
- [x] Header actions show a primary `Save` button that is disabled while the file is clean.
- [x] Editing the DMN model changes the tag to `Unsaved`, enables Save and posts the latest XML to the host.
- [x] A failed save keeps `Unsaved` and shows an InlineError with Retry.

### Form file save toolbar

- [x] Header shows a `Saved` status tag next to the title in file mode.
- [x] Header actions show a primary `Save` button that is disabled while the file is clean.
- [x] Adding a field changes the tag to `Unsaved`, enables Save and posts the latest schema JSON to the host.
- [x] A failed save keeps `Unsaved` and shows an InlineError with Retry.

### OpenFlowKit canvas save status

- [x] Top bar status pill shows `Saved` after load and `Unsaved` after a canvas edit.
- [x] Clicking Save disables the Save button and shows `Saving…` while the save is in flight.
- [x] A successful host result returns the pill to `Saved` and re-enables Save.
- [x] A failed host result shows `Save failed` with the reason in the pill title and re-enables Save.
