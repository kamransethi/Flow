# Feature Specification: dmn-form-panels

**Mockup**: `specs/201-dmn-form-panels/mockup-dmn-form-panels.html`
**Spec**: `201-dmn-form-panels`
**Created**: 2026-12-22
**Status**: In progress
**Workflow**: mockup-frames
**Related**: `specs/198-dmn-form-modelers/spec.md` (FR-003, AC-003)

## Sections

- Problem
- Frame requirements
- Decisions
- Behaviour
- Design
- Out of scope
- Testing
- Files

## Problem

Spec 198 adds two modeler surfaces and two embed cards on the spec 196
`ModelerPanel` seam before either exists in the product: a DMN panel and embed
card (Phase B) and a Form designer panel and live embed card (Phase C). These
frames pin the existing ModelerPanel chrome and the engine canvases so the new
surfaces converge on the shared shell rather than inventing a new design.

## Frame requirements

### dmn-panel-file — DMN panel file mode

Mockup frame: `dmn-panel-file`

Required elements from the mockup:

- PanelShell header with the `DMN decision` title, file name, mark, shared zoom
  group (Zoom out, percentage readout, Zoom in) and Fit diagram slot.
- Toolbar row with Undo and Redo, a DMN view switcher (Diagram and Decision
  table tabs), and Search diagram, above the dmn-js canvas.
- dmn-js DRD canvas with its palette (Decision, Input data, Business knowledge
  model, Text annotation) and the decision requirements diagram.
- Shared Flow status bar at the foot of the panel.

Production mapping and design decisions:

- `src/webview/dmn-panel/DmnApp.tsx` renders the shared `ModelerPanel` chrome
  (`src/webview/components/ModelerPanel.tsx`) with the dmn-js `Modeler` mounted
  in `#dmn-canvas`, exactly like `BpmnApp.tsx` does for bpmn-js.
- File mode is the `.dmn` custom editor (`src/editor/modelerPanel.ts`); the
  chrome is identical to the BPMN file editor (no Apply/Cancel actions).

### dmn-embed-card — DMN embed card

Mockup frame: `dmn-embed-card`

Required elements from the mockup:

- Embed card header with format label and linked file name.
- Toolbar actions Copy DMN XML, Export (Copy as SVG and Save as SVG) and Open in
  DMN editor.
- Cached DRD SVG preview in the `.dmn-block-svg-preview` wrapper.

Production mapping and design decisions:

- `src/webview/extensions/contentRenderers/dmnRenderer.ts` on the shared
  `createRendererCard` + `uiDomEmbedCard` pattern (golden: `bpmnRenderer.ts`),
  with the shared `flow-preview` comment codec and the offscreen DRD SVG
  preview round trip.

### form-panel-designer — Form panel designer

Mockup frame: `form-panel-designer`

Required elements from the mockup:

- PanelShell header with the `Form` title, file name, shared zoom group and Fit
  diagram slot, plus Cancel and Apply to note in block mode.
- Toolbar row with Undo and Redo above the designer.
- @bpmn-io/form-js designer with the Components palette (Text field, Number,
  Checkbox, Select, Text area, Button), the Form canvas and the Field
  properties panel.
- Shared Flow status bar at the foot of the panel.

Production mapping and design decisions:

- Phase C (`src/webview/form-panel/`) reuses the same shared `ModelerPanel` <!-- lint-docs-ignore -->
  chrome and mounts the form-js `FormEditor` in `#form-canvas`; schema JSON is
  the panel content.

### form-live-embed-card — Form live embed card

Mockup frame: `form-live-embed-card`

Required elements from the mockup:

- Embed card header with format label and linked file name.
- Toolbar actions Copy form schema, Export and Open in Form editor.
- Live form preview rendered with the form-js `Form` renderer (Full name,
  Email, Priority, Notes, Submit request), with no cached SVG comment.

Production mapping and design decisions:

- Phase C (`src/webview/extensions/contentRenderers/formRenderer.ts`) renders <!-- lint-docs-ignore -->
  the form live in the card (spreadsheet precedent: owns its DOM and cleans up
  in `disposePreview`), with no `flow-preview` cache and no offscreen round
  trip.

## Decisions

- Both panels use the existing `ModelerPanel` chrome; the engine canvas is the
  only swapped part. The mockup does not add a new design.
- Zoom controls live in the PanelShell `zoom`/`fit` slots (shared `panelZoom`
  labels), not in the toolbar row.
- The DMN view switcher is exposed through dmn-js's own view list
  (`views.changed` / `open(view)`) with the engine's drill-down and View DRD
  affordances kept intact.
- Form rows stay `todo` until Phase C implements and verifies them.

## Behaviour

| Trigger | Result |
| --- | --- |
| Open a `.dmn` file | DMN panel opens in file mode with the DRD and shared chrome |
| Double-click a decision or use the view switcher | Decision table editor opens in the same panel chrome |
| Edit in the DMN panel | File mode marks the document dirty; block mode enables Apply to note |
| Open a ```dmn block with a cached preview | DMN embed card shows Copy DMN XML, Export and Open in DMN editor |
| Open a ```form block (Phase C) | Live form renders in the embed card, disposing cleanly on re-render |

## Design

Reuse shared Flow tokens, components and panel chrome. No new shared piece: the
DMN adapter is a thin engine adapter on the spec 196 seam; the Form adapter
follows the same pattern in Phase C.

## Out of scope

- DMN element links (ADR 0026 follow-up).
- Form submissions/filled data and any data sidecar.
- Redesigning the ModelerPanel chrome.

## Testing

- Playwright harness tests for the DMN panel and embed card.
- Fresh rendered screenshots under `specs/201-dmn-form-panels/acceptance/dmn-form-panels/`
  with `npm run acceptance:verify -- specs/201-dmn-form-panels/acceptance/dmn-form-panels.md`.
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `src/webview/dmn-panel/*` | DMN adapter on the shared ModelerPanel chrome |
| `src/webview/extensions/contentRenderers/dmnRenderer.ts` | DMN embed card |
| `src/webview/form-panel/*` | Form designer adapter (Phase C) <!-- lint-docs-ignore --> |
| `src/webview/extensions/contentRenderers/formRenderer.ts` | Form live embed card (Phase C) <!-- lint-docs-ignore --> |
