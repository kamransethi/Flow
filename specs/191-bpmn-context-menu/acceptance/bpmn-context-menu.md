# Frame acceptance — bpmn-context-menu

Spec: specs/191-bpmn-context-menu/spec.md
Mockup: specs/191-bpmn-context-menu/bpmn-context-menu.html
Manifest: specs/191-bpmn-context-menu/acceptance/bpmn-context-menu.frames.json
Created: 2026-12-21

| Frame / menu | Owning production surface | Concrete change | Test / check | Fresh screenshot | Status |
| --- | --- | --- | --- | --- | --- |
| bpmn-element-context-menu — Task element menu | `src/webview/bpmn-panel/bpmnContextMenu.ts`, `src/webview/bpmn-panel/BpmnApp.tsx`, `src/webview/bpmn-panel/bpmnEditorControls.ts`, `src/webview/core/uiDomContextMenu.ts`, `src/webview/shared/ui/menu.css` | Flow context menu on the BPMN canvas with clipboard, Rename, Change type…, Append, Add text annotation, Color, Link, Size… and danger Delete per shape type plus optional menu swatches | `npx playwright test src/__tests__/playwright/bpmn-panel.spec.ts` | `specs/191-bpmn-context-menu/acceptance/bpmn-context-menu/bpmn-element-context-menu.png` | complete |
| bpmn-append-and-color-submenus — Append and Color submenus | `src/webview/bpmn-panel/bpmnContextMenu.ts`, `src/webview/bpmn-panel/bpmnEditorControls.ts`, `src/webview/bpmn-panel/bpmnLinks.ts`, `src/webview/core/uiDomButtons.ts`, `src/webview/components/Menu.tsx` | Append, Color and Link submenus with context-pad append targets, seven color presets with fill/stroke swatches and current-preset check, and Link edit/open/remove | `npx playwright test src/__tests__/playwright/bpmn-panel.spec.ts` | `specs/191-bpmn-context-menu/acceptance/bpmn-context-menu/bpmn-append-and-color-submenus.png` | complete |
| bpmn-event-and-gateway-menus — Event and gateway menus | `src/webview/bpmn-panel/bpmnContextMenu.ts`, `src/webview/bpmn-panel/bpmnEditorControls.ts`, `src/webview/bpmn-panel/bpmnResize.ts` | Type-aware event and gateway menus: event definitions and append/Size for events, gateway types and append without Size for gateways | `npx playwright test src/__tests__/playwright/bpmn-panel.spec.ts` | `specs/191-bpmn-context-menu/acceptance/bpmn-context-menu/bpmn-event-and-gateway-menus.png` | complete |
| bpmn-subprocess-context-menu — Sub-process menu | `src/webview/bpmn-panel/bpmnContextMenu.ts`, `src/webview/bpmn-panel/bpmnEditorControls.ts`, `src/webview/bpmn-panel/bpmnResize.ts` | Sub-process menu with Change type…, Collapse/Expand sub-process, Append, annotation, Color, Link, Size… and danger Delete | `npx playwright test src/__tests__/playwright/bpmn-panel.spec.ts` | `specs/191-bpmn-context-menu/acceptance/bpmn-context-menu/bpmn-subprocess-context-menu.png` | complete |
| bpmn-pool-and-lane-menus — Pool and lane menus | `src/webview/bpmn-panel/bpmnContextMenu.ts`, `src/webview/bpmn-panel/bpmnEditorControls.ts`, `src/webview/bpmn-panel/bpmnResize.ts` | Pool/lane menu with Collapse/Expand pool, Change type… on pools, Add lane above/below and Divide into lanes per context-pad rules | `npx playwright test src/__tests__/playwright/bpmn-panel.spec.ts` | `specs/191-bpmn-context-menu/acceptance/bpmn-context-menu/bpmn-pool-and-lane-menus.png` | complete |
| bpmn-data-annotation-group-menus — Data, annotation and group menus | `src/webview/bpmn-panel/bpmnContextMenu.ts`, `src/webview/bpmn-panel/bpmnEditorControls.ts`, `src/webview/bpmn-panel/bpmnResize.ts` | Data reference menu with Change type… and Add text annotation, text annotation Edit text/Size and group Rename/Size without Change type… | `npx playwright test src/__tests__/playwright/bpmn-panel.spec.ts` | `specs/191-bpmn-context-menu/acceptance/bpmn-context-menu/bpmn-data-annotation-group-menus.png` | complete |
| bpmn-connection-menus — Connection menus | `src/webview/bpmn-panel/bpmnContextMenu.ts`, `src/webview/bpmn-panel/bpmnEditorControls.ts`, `src/webview/bpmn-panel/bpmnLinks.ts` | Sequence flow Change flow type…/Add text annotation and message-flow/association menus that keep only applicable connection actions | `npx playwright test src/__tests__/playwright/bpmn-panel.spec.ts` | `specs/191-bpmn-context-menu/acceptance/bpmn-context-menu/bpmn-connection-menus.png` | complete |
| bpmn-multi-selection-context-menu — Multi-selection menu | `src/webview/bpmn-panel/bpmnContextMenu.ts`, `src/webview/bpmn-panel/bpmnEditorControls.ts` | Multi-selection menu with clipboard, Color, Align submenu, Distribute, Space evenly and danger Delete selection while keeping the selection | `npx playwright test src/__tests__/playwright/bpmn-panel.spec.ts` | `specs/191-bpmn-context-menu/acceptance/bpmn-context-menu/bpmn-multi-selection-context-menu.png` | complete |
| bpmn-canvas-context-menu — Canvas menu | `src/webview/bpmn-panel/bpmnContextMenu.ts`, `src/webview/bpmn-panel/BpmnApp.tsx`, `src/webview/bpmn-panel/bpmnEditorControls.ts` | Canvas-background menu with Paste, Select all, Move to origin, Grid snapping checkbox, Fit diagram and Reset zoom to 100% | `npx playwright test src/__tests__/playwright/bpmn-panel.spec.ts` | `specs/191-bpmn-context-menu/acceptance/bpmn-context-menu/bpmn-canvas-context-menu.png` | complete |
| bpmn-change-type-popup-and-labels — Change type popup and label behaviour | `src/webview/bpmn-panel/bpmnContextMenu.ts`, `src/webview/bpmn-panel/BpmnApp.tsx`, `src/webview/bpmn-panel/bpmnEditorControls.ts` | Change type opens the stock searchable bpmn-js replace popup at the click point; labels resolve to their owner and native text menus stay in editing/search/popovers | `npx playwright test src/__tests__/playwright/bpmn-panel.spec.ts` | `specs/191-bpmn-context-menu/acceptance/bpmn-context-menu/bpmn-change-type-popup-and-labels.png` | complete |

## Required items

### bpmn-element-context-menu — Task element menu

- [x] Right-clicking an unselected task selects it and opens a Flow menu in the shared `ui-menu` look instead of the native text menu.
- [x] Clipboard section shows Cut, Copy, Paste and Duplicate using the bpmn-js diagram clipboard, with Ctrl/Cmd shortcut hints and Paste disabled with a reason when the clipboard is empty.
- [x] Edit and type-specific entries show Rename, Change type…, Append submenu trigger, Add text annotation, Color submenu trigger, Link submenu trigger and Size… for the resizable task.
- [x] Delete is the single red danger item behind a separator at the bottom of the menu.

### bpmn-append-and-color-submenus — Append and Color submenus

- [x] Append submenu lists Append task, Append gateway, Append end event and Append intermediate/boundary event for a task, with Add text annotation as a separate top-level item.
- [x] Color submenu lists Default, Blue, Green, Amber, Red, Violet and Slate with fill/stroke swatches and a check mark on the current preset.
- [x] Link submenu lists Edit link…, Open link and Remove link, with Open link and Remove link only when the element has a link and Remove link styled as danger.
- [x] Color and Link submenus are the only submenu level and close with the parent menu.

### bpmn-event-and-gateway-menus — Event and gateway menus

- [x] Start event menu shows clipboard, Rename, Change type…, Append, Color, Link, Size… and danger Delete, with event-direct editing and square-event Size.
- [x] Exclusive gateway menu shows clipboard, Rename, Change type…, Append, Color, Link and danger Delete and omits Size… because gateways are not resizable.
- [x] Event-based gateway Append offers the event-based append set and end events omit Append actions that bpmn-js does not allow.

### bpmn-subprocess-context-menu — Sub-process menu

- [x] Expanded sub-process menu shows Cut, Copy, Paste, Duplicate, Rename, Change type…, Collapse sub-process, Append, Add text annotation, Color, Link, Size… and danger Delete.
- [x] Activating Collapse sub-process toggles collapse in one undoable command and the item switches to Expand sub-process.
- [x] Menu renders with a Flow popover above the canvas in both light and dark themes without clipping.

### bpmn-pool-and-lane-menus — Pool and lane menus

- [x] Expanded pool menu shows Change type…, Collapse pool, Add lane above, Add lane below, Divide into two lanes, Divide into three lanes, Color, Link, Size… and danger Delete.
- [x] Lane menu shows Add lane above, Add lane below, Divide into two lanes (when eligible), Color, Link, Size… and danger Delete, and omits Change type….
- [x] Lane actions use bpmn-js modeling, are one undoable command and follow the same eligibility conditions as the context pad.

### bpmn-data-annotation-group-menus — Data, annotation and group menus

- [x] Data object / data store menu shows Rename, Change type…, Add text annotation, Color and Link and omits Size….
- [x] Text annotation menu shows Edit text, Color, Link, Size… and danger Delete.
- [x] Group menu shows Rename, Color, Link, Size… and danger Delete without Change type….

### bpmn-connection-menus — Connection menus

- [x] Sequence flow menu shows Cut, Copy, Paste, Duplicate, Rename, Change flow type…, Add text annotation, Color, Link and danger Delete.
- [x] Message flow / association menu omits Change flow type… and Size… and keeps the applicable clipboard, Rename, Add text annotation (message flow), Color, Link and Delete entries.
- [x] Connection Color applies to stroke only and the menu targets the connection under the pointer.

### bpmn-multi-selection-context-menu — Multi-selection menu

- [x] Right-clicking one element of a multi-selection keeps all selected elements and opens the selection menu.
- [x] Menu shows clipboard, Color, Align submenu, Distribute horizontally/vertically, Space evenly horizontally/vertically and danger Delete selection.
- [x] Ineligible Align/Distribute/Space evenly entries stay visible disabled with the toolbar reasons, and single-element items are omitted.

### bpmn-canvas-context-menu — Canvas menu

- [x] Right-clicking empty canvas suppresses the native menu, leaves the selection unchanged and opens the canvas menu.
- [x] Canvas menu shows Paste, Select all, Move to origin, Grid snapping (checked state), Fit diagram and Reset zoom to 100%.
- [x] Paste is disabled with a reason when the diagram clipboard is empty; grid toggle and zoom/fit actions update and stay in sync with the toolbar.

### bpmn-change-type-popup-and-labels — Change type popup and label behaviour

- [x] Change type… closes the Flow menu and opens the searchable bpmn-js replace popup at the click point with the element's replacement entries and loop/multi-instance/compensation headers.
- [x] Right-clicking a label opens its owner element's menu and Rename focuses label direct editing.
- [x] The native text menu remains available inside the inline label editor, search pad and Flow popovers, and focus returns to the canvas after the Flow menu closes.
