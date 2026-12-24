# Frame acceptance — dmn-form-panels

Spec: specs/201-dmn-form-panels/spec.md
Mockup: specs/201-dmn-form-panels/mockup-dmn-form-panels.html
Manifest: specs/201-dmn-form-panels/acceptance/dmn-form-panels.frames.json
Created: 2026-12-22

| Frame / menu | Owning production surface | Concrete change | Test / check | Fresh screenshot | Status |
| --- | --- | --- | --- | --- | --- |
| dmn-panel-file — DMN panel file mode | `src/webview/dmn-panel/DmnApp.tsx`, `src/webview/components/ModelerPanel.tsx`, `src/webview/dmn-panel/dmnModeler.ts`, `src/webview/dmn-panel/dmn-panel.css`, `src/webview/dmn-panel/dmn-dark.css` | DMN panel file mode on the shared ModelerPanel chrome with shared zoom slots, Undo/Redo, DRD/decision-table views and Search | `npx playwright test src/__tests__/playwright/dmn-panel.spec.ts` | `specs/201-dmn-form-panels/acceptance/dmn-form-panels/dmn-panel-file.png` | complete |
| dmn-embed-card — DMN embed card | `src/webview/extensions/contentRenderers/dmnRenderer.ts`, `src/webview/extensions/dmn.ts`, `src/webview/dmn-panel/previewLoader.ts`, `src/webview/core/uiDomEmbedCard.ts` | Cached DRD SVG embed card with Copy DMN XML, Export (Copy as SVG, Save as SVG) and Open in DMN editor | `npx playwright test src/__tests__/playwright/dmn-embed.spec.ts` | `specs/201-dmn-form-panels/acceptance/dmn-form-panels/dmn-embed-card.png` | complete |
| form-panel-designer — Form panel designer | `src/webview/form-panel/FormApp.tsx`, `src/webview/form-panel/FormToolbar.tsx`, `src/webview/form-panel/formModeler.ts`, `src/webview/form-panel/form-panel.css`, `src/webview/form-panel/form-dark.css`, `src/webview/components/ModelerPanel.tsx` | Form designer on the shared ModelerPanel chrome with form-js palette, canvas and properties plus shared zoom | `npx playwright test src/__tests__/playwright/form-panel.spec.ts` | `specs/201-dmn-form-panels/acceptance/dmn-form-panels/form-panel-designer.png` | complete |
| form-live-embed-card — Form live embed card | `src/webview/extensions/contentRenderers/formRenderer.ts`, `src/webview/extensions/form.ts`, `src/webview/extensions/formEmbed.css`, `src/webview/core/uiDomEmbedCard.ts` | Live form-js renderer card with Copy form schema, Export and Open in Form editor, disposing cleanly on re-render | `npx playwright test src/__tests__/playwright/form-embed.spec.ts` | `specs/201-dmn-form-panels/acceptance/dmn-form-panels/form-live-embed-card.png` | complete |

## Required items

### dmn-panel-file — DMN panel file mode

- [x] PanelShell header shows the `DMN decision` title, file name, mark, shared zoom group (Zoom out, percentage readout, Zoom in) and Fit diagram slot.
- [x] Toolbar row directly under the header shows Undo and Redo with live command-stack state, Diagram, Decision table and Literal expression view tabs, and Search diagram.
- [x] dmn-js DRD canvas shows the palette with named tool titles (Decision, Input data, Business knowledge model, Text annotation) and the editable decision requirements diagram.
- [x] Choosing a decision table view opens the dmn-js decision table editor in the same chrome with its hit policy, inputs, outputs and rule cells editable.
- [x] Shared Flow status bar renders at the foot of the panel and file mode reports edits as VS Code dirty state.

### dmn-embed-card — DMN embed card

- [x] Embed card title row shows the DMN decision label (and the linked file name in file mode).
- [x] Toolbar actions Copy DMN XML, Export (Copy as SVG and Save as SVG) and Open in DMN editor use the shared embed-card wording and icons.
- [x] The cached DRD preview renders inside `.dmn-block-svg-preview` from the `flow-preview` comment codec.
- [x] Malformed XML shows the distinct DMN error branch with an Open editor action; an empty block shows its empty state.

### form-panel-designer — Form panel designer

- [x] PanelShell header shows the `Form` title, file name, shared zoom group and Fit diagram slot, with Cancel and Apply to note in block mode.
- [x] Toolbar row directly under the header shows Undo and Redo with live command-stack state.
- [x] @bpmn-io/form-js designer renders the Components palette (Text field, Number, Checkbox, Select, Text area, Button), the Form canvas and the Field properties panel.
- [x] Schema edits report through the modeler sync path; file mode marks the document dirty and errors carry InlineError with Retry.
- [x] Shared Flow status bar renders at the foot of the panel.

### form-live-embed-card — Form live embed card

- [x] Embed card header shows the Form label and linked file name.
- [x] Toolbar actions Copy form schema, Export and Open in Form editor use the shared embed-card wording and icons.
- [x] The form-js `Form` renderer renders the actual fields live in the card (Full name, Email, Priority, Notes, Submit request) with no cached SVG comment.
- [x] Re-rendering or removing the card disposes the previous form renderer cleanly; a malformed schema shows the distinct error branch.
