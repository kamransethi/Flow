# Frame acceptance — bpmn-editor-features

Spec: specs/188-bpmn-editor-features/spec.md
Mockup: (manual)
Manifest: specs/188-bpmn-editor-features/acceptance/bpmn-editor-features.frames.json
Created: 2026-12-20

| Frame / menu | Owning production surface | Concrete change | Test / check | Fresh screenshot | Status |
| --- | --- | --- | --- | --- | --- |
| BPMN selection toolbar | `src/webview/bpmn-panel/BpmnToolbar.tsx`, `src/webview/bpmn-panel/bpmnEditorControls.ts`, `src/webview/bpmn-panel/BpmnApp.tsx` | One Flow toolbar row under the header with align, distribute, space-evenly, move-to-origin, color, size and link controls and state sync | `npx playwright test src/__tests__/playwright/bpmn-panel.spec.ts` | `specs/188-bpmn-editor-features/acceptance/bpmn-editor-features/bpmn-selection-toolbar.png` | complete |
| BPMN color and theme | `src/webview/bpmn-panel/BpmnToolbar.tsx`, `src/webview/bpmn-panel/bpmnEditorControls.ts`, `src/webview/bpmn-panel/bpmn-dark.css`, `src/webview/shared/tokens/semantic.css` | Curated color palette popover, Default reset, mixed state, explicit DI colors preserved in light and dark themes | `npx playwright test src/__tests__/playwright/bpmn-panel.spec.ts` | `specs/188-bpmn-editor-features/acceptance/bpmn-editor-features/bpmn-color-and-theme.png` | complete |
| BPMN element links | `src/webview/bpmn-panel/BpmnToolbar.tsx`, `src/webview/bpmn-panel/bpmnLinks.ts`, `src/editor/modelerPanel.ts`, `src/editor/diagramCustomEditors.ts`, `src/editor/utils/linkNavigation.ts` | Link popover, Flow extension storage, accessible editor badge, host external/file routing and validation | `npx playwright test src/__tests__/playwright/bpmn-panel.spec.ts` | `specs/188-bpmn-editor-features/acceptance/bpmn-editor-features/bpmn-element-links.png` | complete |
| BPMN resize and spacing | `src/webview/bpmn-panel/bpmnResize.ts`, `src/webview/bpmn-panel/bpmnEditorControls.ts`, `src/webview/bpmn-panel/BpmnToolbar.tsx` | Activity and square-event resize handles with minimums, size popover and equal edge-gap spacing | `npx playwright test src/__tests__/playwright/bpmn-panel.spec.ts` | `specs/188-bpmn-editor-features/acceptance/bpmn-editor-features/bpmn-resize-and-spacing.png` | complete |
| BPMN canvas controls | `src/webview/bpmn-panel/BpmnToolbar.tsx`, `src/webview/bpmn-panel/bpmnEditorControls.ts`, `src/webview/bpmn-panel/bpmn-dark.css` | Undo/redo, zoom readout and Fit, grid snapping toggle, search entry and themed bpmn-js chrome | `npx playwright test src/__tests__/playwright/bpmn-panel.spec.ts` | `specs/188-bpmn-editor-features/acceptance/bpmn-editor-features/bpmn-canvas-controls.png` | complete |

## Required items

### BPMN selection toolbar

- [x] One Flow toolbar row directly under the PanelShell header and above the canvas, not covering bpmn-js palette, context pad, popup or search pad.
- [x] Six align buttons, two distribute buttons, two space-evenly buttons and Move to origin that follow bpmn-js/Flow rules, stay visible but disabled with reasons when ineligible, and act in one undoable command.
- [x] Color button for any non-empty selection, Size button for exactly one resizable shape and Link button for exactly one non-label element, all keyboard accessible with visible focus.
- [x] Toolbar state stays in sync with selection changes, undo/redo, external XML updates and element deletion.

### BPMN color and theme

- [x] Curated palette popover with Default reset, six fill/stroke swatches, accessible names and current-selection state; applies to all selected elements in one undoable command.
- [x] Shapes get fill and stroke, connections get stroke only, labels follow stroke with readable contrast, mixed selections show no current swatch.
- [x] Explicit colors render unchanged in light and dark themes and round-trip through save, external import, Apply to note and the light SVG preview.
- [x] Existing BPMN DI colors are shown on open and matching swatches are preselected.

### BPMN element links

- [x] Link popover with field, Save, Open and Remove actions, accepts http/https/mailto and workspace paths with optional Markdown anchor, shows inline validation for unsafe schemes and removes on empty save.
- [x] Link stored as a Flow extension element in bpmn:extensionElements, preserves other extensions and documentation, and survives save, external update and Apply to note.
- [x] Editor-only link badge on each linked element is a keyboard-accessible native button with accessible target name and tooltip, absent from saved SVG previews.
- [x] Host opens external URLs and workspace files with existing Flow resolution, missing-file warning and unsafe-scheme rejection; native BPMN link events remain in the replace menu.

### BPMN resize and spacing

- [x] Tasks, call activities, collapsed/expanded sub-processes and events show bpmn-js resize handles with 100 x 80 activity minimum, 36 x 36 event minimum and square events; stock resizable types keep native behavior.
- [x] Size button opens a Width/Height popover for one resizable shape with live values, minimum/square validation, one-undo Apply and sync after canvas resize, undo/redo and external import.
- [x] Space evenly horizontal/vertical keeps outer shapes fixed, produces equal edge gaps rounded to the 10 px grid when snapping is on, disables ineligible selections with a reason and is one undo step.
- [x] Grid snapping and Ctrl/Cmd bypass apply to drag resizing, and the existing palette Space tool remains available.

### BPMN canvas controls

- [x] Undo and Redo buttons with live command-stack enabled state and shortcut tooltips.
- [x] Zoom out, percentage readout, Zoom in and Fit controls that stay in sync with wheel and keyboard zoom; readout resets to 100%.
- [x] Grid snapping toggle defaults on, shows pressed state and explains Ctrl/Cmd bypass; Search opens the existing bpmn-js search pad and Ctrl/Cmd+F keeps working.
- [x] No shortcut or focus theft while typing in popovers, search pad or inline labels; bpmn-js palette, context pad, replace menu, search pad, overlays and direct editing receive matching light and dark styles.
