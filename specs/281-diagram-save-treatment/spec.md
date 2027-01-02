# Feature Specification: diagram-save-treatment

**Spec**: `281-diagram-save-treatment`
**Mockup**: `(manual)`
**Created**: 2027-01-02
**Status**: Implemented (2027-01-02)
**Workflow**: spec-kit
**Surfaces**: `src/webview/core/panelSave.ts`, `src/webview/components/ModelerPanel.tsx`, `src/editor/modelerPanel.ts`, `src/editor/textDocumentSave.ts`, `src/shared/payloads/modelerPayloads.ts`, `src/shared/payloads/excalidrawPayloads.ts`, `src/shared/payloads/ofkCanvasPayloads.ts`, `src/editor/diagramCustomEditors.ts`, `src/editor/openflowCanvasBridge.ts`, `src/editor/openflowCanvasChrome.ts`, `src/editor/openflowCanvasProvider.ts`, `src/webview/excalidraw-panel/ExcalidrawApp.tsx`, `src/webview/text-diagram-workbench/mountTextDiagramWorkbench.ts` <!-- lint-docs-ignore -->
**Default state**: On by default — no feature flag. Every Flow-owned diagram/drawing editor shows the shared save treatment: file editors show Save + Saved/Unsaved status, inline/block editors show Apply to note, and Cmd/Ctrl+S runs the same explicit save path.
**Visual evidence**: `specs/281-diagram-save-treatment/acceptance/diagram-save-treatment/bpmn-file-save-toolbar.png`, `dmn-file-save-toolbar.png`, `form-file-save-toolbar.png`, `openflowkit-canvas-save-status.png` <!-- lint-docs-ignore -->
**Distinct from**: `specs/277-diagram-workbench-refinements` by bringing the same explicit save/status/shortcut treatment to the modelers (BPMN/DMN/Form), Excalidraw and OpenFlowKit canvas, not only the shared text-diagram workbench, and by replacing the per-surface save shortcuts and host save helpers with shared ones.

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Frame requirements
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: Make every Flow-owned diagram and drawing surface save predictably from its toolbar and Cmd/Ctrl+S, with a visible Saved/Unsaved status and a clear save error, closing the gap where BPMN, DMN and Form file editors had no Save button or status.
- **Scope**: Shared save status/shortcut helpers, the shared `ModelerPanel` and modeler file host save handshake, Excalidraw save error/shortcut alignment, OpenFlowKit canvas save status/result alignment, text workbench reuse, tests, acceptance evidence and affected existing acceptance re-verification.
- **Assumptions / exclusions**: `draw.io` remains the external `hediet.vscode-drawio` editor with no Flow surface; spreadsheet/office/PDF/HTML outline are document editors, not diagrams/drawings. Canonical modeler files keep VS Code's dirty prompt and Save As/Revert; modeler block-mode Cancel behavior and close guards are unchanged. OpenFlowKit canvas keeps its injected topbar because it wraps the bundled third-party HTML instead of mounting React `PanelShell`.
- **Confirmed paraphrase**: owner approved unifying all Flow diagram surfaces: modelers get file-mode Save + status + explicit host save, Excalidraw/OFK/text workbench align on shared save semantics, and affected tests/screenshots are updated.

## Approaches considered

- **Option 1 (chosen)**: extract only the repeated save primitives (shortcut check, status tag labels, TextDocument write helper) and keep each surface's host-specific persistence (TextDocument, CustomDocument, fence apply, bundled canvas), adding one typed `MODELER_DOCUMENT_SAVE`/`_RESULT` pair for modeler file editors.
- **Option 2**: move every diagram into one React component — rejected: OpenFlowKit wraps a bundled HTML app that posts its own wire protocol, and rewriting it would add an iframe bridge and new CSP surface for little user benefit.
- **Option 3**: add Save only to `ModelerPanel` and leave Excalidraw/OFK duplicated — rejected by the owner's scope choice to unify all Flow-owned surfaces.

## Problem

The text-diagram workbench (Mermaid/OFK text/D2/DOT), Excalidraw and OpenFlowKit canvas already save explicitly, but BPMN, DMN and Form file editors show no Save button, no Saved/Unsaved status and no explicit host save; their file mode relied on VS Code's native dirty state and an async XML flush on Cmd/Ctrl+S. Four surfaces also had separate save shortcuts, status labels and error handling, and OpenFlowKit did not report save failures back to its topbar.

## User scenarios

- As a user editing a `.bpmn`, `.dmn` or `.form` file, I see Save and a Saved status in the header; editing marks it Unsaved, clicking Save or pressing Cmd/Ctrl+S writes the file, and a failure keeps my edits and shows Retry.
- As a user editing a BPMN/DMN/Form block from a note, I still see Cancel and Apply to note; Cmd/Ctrl+S applies to the note and a dirty block shows Unsaved.
- As a user editing an Excalidraw or OpenFlowKit canvas file, Save uses the same shortcut/status vocabulary and a failed write tells me in the panel.
- As a user editing a text diagram, the existing Save/Apply, conflict reload and close guard keep working with the shared status vocabulary.
- As a maintainer, save status labels, the Cmd/Ctrl+S check and TextDocument save writes live in one place instead of four.

## Requirements

- **FR-001**: Add shared webview save primitives: `panelSaveTag()` labels for clean/dirty/saving/conflict/error states and one `isSaveShortcut()` check (Cmd/Ctrl+S, ignoring Alt), reused by the text workbench, Excalidraw and `ModelerPanel`; extract the TextDocument replace/save helper so modeler file saves and text-diagram file saves share it.
- **FR-002**: `ModelerPanel` (shared by BPMN, DMN and Form) tracks dirty state from modeler edits. File mode adds a Save commit-tier header action (disabled when clean/loading, loading while saving) and a Saved/Unsaved header tag; block mode shows Unsaved only when dirty and keeps Cancel + Apply to note.
- **FR-003**: Modeler file mode uses a typed `MODELER_DOCUMENT_SAVE` webview→host message and `MODELER_DOCUMENT_SAVE_RESULT` reply: the webview serializes the latest XML, the host applies it to the `TextDocument` and calls `document.save()`, then reports ok/error. Success clears dirty; failure keeps dirty and shows an InlineError with Retry/Dismiss; wrong format or stale request ids are ignored.
- **FR-004**: Cmd/Ctrl+S in a file-mode modeler prevents default and runs the explicit file save; in block mode it prevents default and runs Apply to note. Existing block-mode Apply/Cancel behavior and tests remain valid.
- **FR-005**: Excalidraw uses the shared shortcut/status helpers, keeps its file Save + Saved/Unsaved tag, surfaces a failed file save in the panel without clearing dirty, and maps block-mode Cmd/Ctrl+S to Apply to note.
- **FR-006**: The OpenFlowKit canvas topbar status shows Saved/Unsaved/Saving…/Save failed; the Save button is disabled while a save is in flight; `OFK_CANVAS_SAVED` carries ok/error so host save failures show Save failed with the reason in its title; existing topbar styling and Save semantics stay.
- **FR-007**: The text-diagram workbench reuses the shared shortcut helper and status tag vocabulary; its Save/Apply behavior, revision conflict handling, reload action and close guard are unchanged.
- **FR-008**: Tests and acceptance evidence cover every changed surface: Playwright modeler file-mode save/status/shortcut/failure for BPMN, DMN and Form; Excalidraw/OFK bridge/provider Jest tests; text workbench regression; E2E or equivalent host save proof; fresh screenshots for the four frame rows; re-verified existing checklists for changed production surfaces.

## Clarifications

- **Modeler file save vs VS Code native save**: file mode remains a `CustomTextEditorProvider` on a `TextDocument`; the explicit Save applies the latest XML then calls `document.save()`, so VS Code's dirty dot, Save As, Revert and hot exit still work.
- **Modeler block dirty tag**: shown only when dirty to keep existing clean block screenshots visually stable; file mode always shows Saved or Unsaved.
- **OpenFlowKit topbar**: remains injected HTML/CSS/JS around the bundled canvas; status semantics and error report are aligned, not moved into `PanelShell`.
- **Save failure UI**: modelers use the existing body InlineError with Retry/Dismiss; Excalidraw uses its existing PanelStatus error; OpenFlowKit shows Save failed in the status pill with the error in its title.
- **No new dependencies or settings**: all changes use existing components, messages and helpers.

## Acceptance criteria

- **AC-001** (Journey, FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007): Playwright/DOM journeys prove BPMN, DMN and Form file mode show Save + Saved, dirty on edit, save latest content, clear on success, keep dirty + show Retry on failure, and support Cmd/Ctrl+S; block mode Apply/Cmd+S still work; Excalidraw and OFK status/shortcut behavior and text workbench save/conflict/guard tests still pass. Screenshots for the four frame rows are captured and viewed.
- **AC-002** (FR-001): `shortcutKeys` tests cover Alt exclusion; `panelSaveTag` tests cover all status labels; shared TextDocument helper tests cover apply+save and fallback write.
- **AC-003** (FR-003, FR-004): Jest host tests verify `MODELER_DOCUMENT_SAVE` success/failure for a modeler file editor, ignoring wrong format/request id, and webview tests verify request/success/failure/retry and block shortcut.
- **AC-004** (FR-005, FR-006): Jest tests verify Excalidraw file save failure keeps dirty and block shortcut applies; bridge/provider tests verify OpenFlowKit Saved/Unsaved/Saving/Save failed status and ok/error result payloads.
- **AC-005** (Journey, FR-008): `npm run lint:all`, focused tests, `npm run gate`, `flow-reviewer` pass; spec 281 acceptance checklist has four complete rows verified with `acceptance:verify`; existing affected acceptance checklists (188/191/201 and any changed-surface checklist) are re-verified.

## Frame requirements

### BPMN file save toolbar

Mockup frame: `bpmn-file-save-toolbar`

Required elements:

- `PanelShell` header shows `Saved` (or `Unsaved` after an edit) tag next to the title and a primary `Save` button in the actions slot, disabled when clean.
- Editing a BPMN task marks the tag `Unsaved` and enables Save; clicking Save posts the latest BPMN XML and shows `Saving…` while in flight.
- After the host save result, the tag returns to `Saved` and Save disables again; a failed save shows an InlineError with Retry in the body and keeps `Unsaved`.

Production mapping: `src/webview/components/ModelerPanel.tsx` + `src/editor/modelerPanel.ts` on the shared `BpmnApp`/`ModelerPanel` path.

### DMN file save toolbar

Mockup frame: `dmn-file-save-toolbar`

Required elements:

- Same header `Saved`/`Unsaved` tag and primary `Save` button in DMN file mode alongside the shared zoom controls and DMN toolbar.
- Editing the DRD or decision table marks `Unsaved`, enables Save and saves the latest DMN XML through the host handshake; failure keeps dirty with Retry.
- Block mode keeps Cancel + Apply to note and shows `Unsaved` only after an edit.

Production mapping: `src/webview/components/ModelerPanel.tsx` + `src/webview/dmn-panel/DmnApp.tsx`.

### Form file save toolbar

Mockup frame: `form-file-save-toolbar`

Required elements:

- Same header `Saved`/`Unsaved` tag and primary `Save` button in Form file mode alongside the shared zoom controls and Form toolbar.
- Adding a field marks `Unsaved` and enables Save; Save writes the latest form schema JSON through the host handshake; failure keeps dirty with Retry.
- Block mode keeps Cancel + Apply to note and shows `Unsaved` only after an edit.

Production mapping: `src/webview/components/ModelerPanel.tsx` + `src/webview/form-panel/FormApp.tsx`.

### OpenFlowKit canvas save status

Mockup frame: `openflowkit-canvas-save-status`

Required elements:

- Injected Flow top bar shows a status pill (`Saved` / `Unsaved` / `Saving…` / `Save failed`) with `role="status"` and `aria-live="polite"` beside the canvas title.
- Save button keeps the shared primary style, disables while a save is in flight, and saves via `OFK_CANVAS_SAVE`; a host failure shows `Save failed` with the reason in the pill title.

Production mapping: `src/editor/openflowCanvasBridge.ts` + `src/editor/openflowCanvasProvider.ts`.

## Out of scope

- A Flow-hosted draw.io editor (`.drawio.svg` remains external via `hediet.vscode-drawio`).
- Spreadsheet, Office, PDF and HTML outline save chrome (document editors, not diagrams/drawings).
- New conflict detection or close guards for modelers, Excalidraw or OpenFlowKit beyond existing behavior.
- Moving the OpenFlowKit canvas into React `PanelShell` or adding an iframe bridge.

## Testing

- Playwright: `src/__tests__/playwright/bpmn-panel.spec.ts`, `dmn-panel.spec.ts`, `form-panel.spec.ts` (file-mode Save/status/shortcut/failure + screenshots), `excalidraw.spec.ts` updates, new `ofk-canvas-chrome.spec.ts` for status screenshots.
- Jest: `src/__tests__/webview/panels/{bpmn,dmn,form}Panel.test.tsx`, `src/__tests__/webview/panels/excalidrawFileMode.test.tsx`, `src/__tests__/editor/diagramCustomEditors.test.ts`, `src/__tests__/editor/diagramFileDocumentSync.test.ts`, `src/__tests__/editor/openflowCanvasBridge.test.ts`, `src/__tests__/editor/openflowCanvasProvider.test.ts`, `src/__tests__/editor/shortcutKeys.test.ts`, new shared helper tests.
- E2E: `src/__tests__/e2e/45-unified-diagram.spec.ts` or a focused `.form`/`.bpmn` save journey if needed.
- Proof: focused tests, `npm run lint:all`, `flow-reviewer`, `npm run gate`, `npm run acceptance:verify -- specs/281-diagram-save-treatment/acceptance/diagram-save-treatment.md`, re-verify affected checklists.

## Files

| File | Role |
| --- | --- |
| `src/webview/core/panelSave.ts` | Shared save status labels and shortcut re-export |
| `src/editor/textDocumentSave.ts` | Shared TextDocument replace/save helper |
| `src/webview/components/ModelerPanel.tsx` | Modeler dirty tracking, file Save/status, block dirty tag, shortcuts |
| `src/editor/modelerPanel.ts` | Modeler file `MODELER_DOCUMENT_SAVE` handler and result |
| `src/shared/payloads/modelerPayloads.ts` | Typed modeler save request/result payloads |
| `src/shared/payloads/excalidrawPayloads.ts` | Optional save result ok/error |
| `src/shared/payloads/ofkCanvasPayloads.ts` | Optional canvas saved ok/error |
| `src/webview/excalidraw-panel/ExcalidrawApp.tsx` | Shared shortcut/status, block shortcut, save failure |
| `src/editor/diagramCustomEditors.ts` | Drawing file save result ok/error |
| `src/editor/openflowCanvasBridge.ts` | Canvas status pill, Saving state, failure display |
| `src/editor/openflowCanvasProvider.ts` | Canvas save result ok/error reporting |
| `src/webview/text-diagram-workbench/mountTextDiagramWorkbench.ts` | Shared shortcut/status helper reuse |
| Tests and spec 281 artifacts | Verification and acceptance evidence |
