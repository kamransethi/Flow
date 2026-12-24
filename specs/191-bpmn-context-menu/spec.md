# Feature Specification: bpmn-context-menu

**Mockup**: `specs/191-bpmn-context-menu/bpmn-context-menu.html`
**Spec**: `191-bpmn-context-menu`
**Created**: 2026-12-21
**Status**: Implemented (2026-12-21)
**Workflow**: mockup-frames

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

The BPMN panel (`src/webview/bpmn-panel/BpmnApp.tsx`) has no `contextmenu`
handler, so right-clicking the canvas opens the webview's native text menu
(Cut / Copy / Paste), which cannot mark up, convert, link, resize or arrange
BPMN elements. The toolbar added in spec 188 exposes common edits, but every
shape type still lacks a shape-specific right-click menu: events, tasks,
sub-processes, gateways, pools and lanes, data references, annotations, groups,
connections, multi-selections and the empty canvas all need the actions that
apply to them. bpmn-js already provides the commands (diagram clipboard,
direct editing, replace popup, append/lane/collapse modeling), so the change is
a Flow menu built from those services plus a shared color-swatch menu item.

## Frame requirements

### bpmn-element-context-menu — Task element menu

Mockup frame: `bpmn-element-context-menu`

Required elements from the mockup:

- Cut
- Copy
- Paste
- Duplicate
- Rename
- Change type…
- Append
- Add text annotation
- Color
- Link
- Size…
- Delete

Production mapping and design decisions: Right-clicking an unselected element
selects only that element before opening the Flow menu (`openContextMenu`, one
shared `ui-menu` look). Right-clicking inside a multi-selection keeps the
selection and shows the multi-selection menu. Clipboard items call bpmn-js
`editorActions` (`cut`, `copy`, `paste`, `duplicate`) against the diagram
clipboard; Paste is disabled with “Copy or cut elements first” when the
diagram clipboard is empty. Duplicate is bpmn-js `Ctrl/Cmd+D`. Rename triggers
direct editing (`editorActions.trigger('directEditing')`). Change type… opens
the stock searchable bpmn-js `bpmn-replace` popup at the click point and is
omitted when `popupMenu.isEmpty(element, 'bpmn-replace')`. Append opens a Flow
submenu of flow-node append actions from the context-pad set using `autoPlace`.
Add text annotation uses the same append action where the context pad offers
it. Color opens the preset submenu. Link opens the link submenu. Size… is
shown only for one resizable shape and opens the existing toolbar Size popover
(sharing its validation and Apply). Delete is the danger item, last, using
`rules.allowed('elements.delete', { elements })` and `modeling.removeElements`.
Shortcut hints use `formatShortcut` and match bpmn-js bindings.

### bpmn-append-and-color-submenus — Append and Color submenus

Mockup frame: `bpmn-append-and-color-submenus`

Required elements from the mockup:

- Append task
- Append gateway
- Append end event
- Append intermediate/boundary event
- Default
- Blue
- Green
- Amber
- Red
- Violet
- Slate
- Edit link…
- Open link
- Remove link

Production mapping and design decisions: Append entries follow the bpmn-js
context-pad conditions per element type (ordinary flow node: task, gateway, end
event, intermediate/boundary event; event-based gateway: receive task and
message/timer/conditional/signal intermediate catch events; compensation
boundary: compensation activity; end events, event sub-processes and link
throw events get no append set) and place the new shape with `autoPlace.append`
via `elementFactory`. Add text annotation is a separate top-level item where
the context pad offers it (flow nodes, interaction nodes, data references,
groups, sequence/message flows). Color submenu offers Default plus the six
`--bpmn-color-*` presets,
marks the current preset for a uniform selection (none for mixed), and applies
in one undoable command through the existing `actionColor` / `modeling.setColor`
path; swatches render through a new optional `swatch` on shared menu items.
Link submenu shows Edit link… (opens the existing toolbar Link popover on the
selected element), Open link (only with a stored link, reusing
`OPEN_EXTERNAL_LINK` / `OPEN_FILE_LINK`), and Remove link (danger, only with a
stored link, clears the `<flow:link>` extension through `setElementLink`).

### bpmn-event-and-gateway-menus — Event and gateway menus

Mockup frame: `bpmn-event-and-gateway-menus`

Required elements from the mockup:

- Cut
- Copy
- Paste
- Duplicate
- Rename
- Change type…
- Append
- Color
- Link
- Size…
- Delete

Production mapping and design decisions: Events (start, intermediate, end,
boundary) get Change type… for their replace options (start/intermediate/end
types and event definitions, filtered by the stock bpmn-js replace menu), the
append set allowed by the context pad (none for end events, event sub-processes
and link throw events), and Size… because Flow enables event resize. Gateways
(exclusive, parallel, inclusive, complex, event-based) get Change type… for the
five gateway types and the append set (including the event-based gateway
variant), but no Size… item because gateways are not resizable. Gateway menus
keep Color, Link, Rename and Delete when rules allow.

### bpmn-subprocess-context-menu — Sub-process menu

Mockup frame: `bpmn-subprocess-context-menu`

Required elements from the mockup:

- Cut
- Copy
- Paste
- Duplicate
- Rename
- Change type…
- Collapse sub-process
- Append
- Add text annotation
- Color
- Link
- Size…
- Delete

Production mapping and design decisions: Expanded and collapsed sub-processes,
transactions, ad-hoc sub-processes and event sub-processes get a direct
Collapse sub-process / Expand sub-process item calling
`modeling.toggleCollapse(element)` (in one undoable command) plus Change type…
for the stock replace options (sub-process, transaction, event sub-process,
ad-hoc variants). Append and Add text annotation follow the context-pad set;
Size… is available with the existing 100 × 80 minimum. A collapsed sub-process
still offers Change type… and Expand; labels use the owner menu.

### bpmn-pool-and-lane-menus — Pool and lane menus

Mockup frame: `bpmn-pool-and-lane-menus`

Required elements from the mockup:

- Cut
- Copy
- Paste
- Duplicate
- Rename
- Change type…
- Collapse pool
- Add lane above
- Add lane below
- Divide into two lanes
- Divide into three lanes
- Color
- Link
- Size…
- Delete

Production mapping and design decisions: Expanded pools/participants get
Collapse pool / Expand pool through `modeling.toggleCollapse` and Change type…
for the stock expanded/empty participant replacement (with the existing
“removes content” label when the pool has children). Lane actions mirror
`ContextPadProvider`: Add lane above / Add lane below via
`modeling.addLane(element, 'top' | 'bottom')`; Divide into two / three lanes
via `modeling.splitLane(element, count)` only when the element is expanded, has
fewer than two child lanes and meets the context-pad size thresholds. Lanes get
the same lane actions where applicable and no Change type… item (no replace
entries). Both keep Color, Link, Size… (stock resize) and Delete when rules
allow; Delete is omitted/disabled with a reason when the only lane cannot be
removed.

### bpmn-data-annotation-group-menus — Data, annotation and group menus

Mockup frame: `bpmn-data-annotation-group-menus`

Required elements from the mockup:

- Cut
- Copy
- Paste
- Duplicate
- Rename
- Change type…
- Add text annotation
- Color
- Link
- Delete
- Edit text
- Size…

Production mapping and design decisions: Data object references and data store
references get Change type… (data object ↔ data store through the stock replace
popup), Add text annotation (as the context pad offers) and no Size… item.
Text annotations get Edit text (direct editing, labelled Edit text instead of
Rename), Color, Link, Size… (existing stock resize constraints) and Delete.
Groups get Rename, Color, Link, Size… and Delete. All use the same clipboard,
Link submenu and danger Delete footer.

### bpmn-connection-menus — Connection menus

Mockup frame: `bpmn-connection-menus`

Required elements from the mockup:

- Cut
- Copy
- Paste
- Duplicate
- Rename
- Change flow type…
- Add text annotation
- Color
- Link
- Delete

Production mapping and design decisions: Sequence flows get Change flow type…
opening the stock replace popup with the allowed Sequence / Default /
Conditional flow entries, Rename (label direct editing), Add text annotation
(as context pad), Color (stroke-only via existing palette behavior), Link and
Delete. Message flows, associations and data associations keep the items that
apply to connections: clipboard, Rename where direct editing is supported,
Add text annotation where the context pad offers it (message flow), Color,
Link and Delete; no Change type… or Size… items when the element has no replace
entries or is not a shape. Connection colors affect stroke only.

### bpmn-multi-selection-context-menu — Multi-selection menu

Mockup frame: `bpmn-multi-selection-context-menu`

Required elements from the mockup:

- Cut
- Copy
- Paste
- Duplicate
- Color
- Align
- Distribute horizontally
- Distribute vertically
- Space evenly horizontally
- Space evenly vertically
- Delete selection

Production mapping and design decisions: Right-clicking an element that is
already part of a multi-selection leaves the selection intact and opens one
selection menu. Clipboard items act on the selection; Color opens the preset
submenu applying to all selected elements in one command; Align opens a
submenu with the six rule-driven directions (`elements.align`); Distribute and
Space evenly map to the existing bpmn-js/Flow actions and are hidden or
disabled with the same reasons as the toolbar when ineligible; Delete selection
is the red danger item last. Single-element items (Rename, Change type…,
Collapse, Append, Size…, Link edit) are omitted from a multi-selection.

### bpmn-canvas-context-menu — Canvas menu

Mockup frame: `bpmn-canvas-context-menu`

Required elements from the mockup:

- Paste
- Select all
- Move to origin
- Grid snapping
- Fit diagram
- Reset zoom to 100%

Production mapping and design decisions: Right-clicking the empty canvas
suppresses the native menu and opens a canvas menu; current selection is left
alone. Paste uses the diagram clipboard (disabled with reason when empty);
Select all calls `editorActions.trigger('selectElements')`; Move to origin uses
the existing `moveToOrigin` action; Grid snapping is a checkbox item reflecting
`gridSnapping.isActive()` and toggling it closes the menu; Fit diagram uses
`canvas.zoom('fit-viewport')`; Reset zoom to 100% uses `actionZoomReset`. No
element-only actions appear on the canvas menu.

### bpmn-change-type-popup-and-labels — Change type popup and label behaviour

Mockup frame: `bpmn-change-type-popup-and-labels`

Required elements from the mockup:

- Start event
- Message start event
- Timer start event
- Conditional start event
- Signal start event
- Intermediate throw event
- End event
- Loop
- Multi-instance
- Compensation

Production mapping and design decisions: Change type… closes the Flow menu and
opens the stock bpmn-js replace popup (`popupMenu.open(element,
'bpmn-replace', point, { title: 'Change element', width: 300, search: true })`)
at the click point;
Flow does not duplicate the replace catalogue. The popup already exposes the
event/task/gateway/sub-process/data/pool/flow options and the loop,
multi-instance and compensation headers, and keeps its light/dark Flow styling
from spec 188. Right-clicking a label resolves to its owner element
(`labelTarget`) so the owner menu opens; Rename/Edit text starts label direct
editing. Native text menus remain available in the direct-editing label input,
the bpmn-js search pad, popups and Flow popovers; only the canvas container
suppresses `contextmenu`. Focus returns to the canvas after menu close
(`canvas.focus()`).

## Decisions

- Use the shared Flow context menu (`openContextMenu`, `ui-menu` tokens) over
  the BPMN canvas; no bespoke BPMN menu component or stylesheet.
- Reuse bpmn-js services for every edit: `editorActions` for clipboard,
  selection, direct editing, undo/redo and remove selection; `modeling` for
  delete, color, lane add/split, collapse and resize; `elementFactory` +
  `autoPlace` for append; `popupMenu` for Change type; `rules` and `clipboard`
  for enablement. All edits remain one undoable command and feed the existing
  dirty/Apply/preview contract.
- Diagram clipboard only: Cut/Copy/Paste/Duplicate use bpmn-js's in-modeler
  clipboard (`copyPaste` + `clipboard`), shared with Ctrl/Cmd+X/C/V/D. No OS
  clipboard XML exchange in this feature.
- Change type opens the stock searchable bpmn-js replace popup instead of a
  duplicated Flow submenu.
- Size… and Edit link… reuse the existing toolbar Size and Link popovers via a
  shared opener from the toolbar; no second size/link form. Open link and
  Remove link are direct menu items.
- Shared menu gets an optional color `swatch` (`{ fill, stroke }`) rendered by
  `openContextMenu` so Color items show preset dots; styles stay in
  `shared/ui/menu.css` with tokens. No harness documentation or token-generator
  changes in this feature (owned by another session).
- Hide structurally inapplicable items; show rule/state-unavailable items
  disabled with a short reason. Danger items are last behind a separator
  (shared ordering already does this).

## Behaviour

| Trigger | Result |
| --- | --- |
| Right-click an unselected element | Select it alone, close any other menu, open its type-aware context menu at the pointer; the native browser menu does not appear. |
| Right-click an element inside a multi-selection | Keep the selection and open the multi-selection menu (clipboard, Color, Align, Distribute, Space evenly, Delete selection). |
| Right-click a label | Resolve to its owner element and open the owner menu; Rename starts direct editing on the label. |
| Right-click empty canvas | Open the canvas menu (Paste, Select all, Move to origin, Grid snapping, Fit, Reset zoom to 100%); current selection is unchanged. |
| Right-click inside the inline label editor, search pad or a Flow popover | Keep the native text context menu; Flow does not intercept it. |
| Menu open, pointer/keys | Arrow keys move, Home/End jump, letters type ahead, Enter/Space activate, Escape and outside click close; focus returns to the canvas SVG. |
| Cut / Copy / Paste / Duplicate | bpmn-js diagram clipboard changes the diagram in one undoable command; Paste is disabled with a reason when the clipboard is empty; undo restores cut/deleted elements. |
| Rename / Edit text | bpmn-js direct editing opens on the element or connection label; Enter commits, Escape cancels, editing marks the file dirty as usual. |
| Change type… / Change flow type… | Closes the Flow menu and opens the bpmn-js replace popup at the pointer with search; choosing an option replaces the element (or flow type) in one undoable command. |
| Append item / Add lane action | Auto-places a new shape after the element or adds/divides lanes using bpmn-js modeling, respecting rules and grid snapping; result is undoable. |
| Collapse / Expand | Toggles sub-process or pool collapse through `modeling.toggleCollapse`; label switches to Expand/Collapse appropriately. |
| Color preset / Default | Applies fill+stroke (shapes) or stroke (connections) to all selected elements in one undoable command; current preset is checked, mixed selection checks none; colors persist in DI and both themes. |
| Link Edit / Open / Remove | Edit link… opens the toolbar Link popover for the element; Open link uses the host external/file link messages; Remove link clears the Flow extension in one undoable command and is styled as danger. |
| Size… | Opens the existing toolbar Size popover with the live width/height and constraints for the selected shape; Apply resizes in one undoable command. |
| Delete / Delete selection | Deletes the allowed elements in one undoable command; disabled with a reason where bpmn-js rules disallow deletion (for example a required lane). |
| Align / Distribute / Space evenly | Multi-selection menu entries act like the toolbar controls in one undoable command and explain disabled states with the toolbar reasons. |
| Canvas Grid snapping / Fit / Reset zoom / Move to origin / Select all | Toggle grid state and close; fit the viewport; reset zoom to 100%; move top-level elements to origin; select all diagram elements; toolbar state stays in sync. |
| External XML update or undo/redo | Context menu closes if open; toolbar, badges and selection-derived state refresh as today. |

## Design

- Reuse `openContextMenu` (`src/webview/core/uiDomContextMenu.ts`) and
  `actionMenuEntry`/`MenuItemEntry`; the menu DOM lives in `body` with the
  shared `ui-menu` styling and top-layer popover placement, so it sits above
  bpmn-js without touching widget z-index. Menu chrome uses existing tokens;
  no new BPMN CSS beyond any shared swatch rule in `shared/ui/menu.css`.
- Add optional `swatch?: { fill: string; stroke?: string }` to
  `MenuItemEntry` and render it in `renderEntry` as a 12px token-bordered dot
  before the label; checked radio state and names stay accessible (color names
  are the labels). Existing menus are unaffected.
<!-- lint-docs-ignore-start -->
- Context menu model is pure and testable in
  `src/webview/bpmn-panel/bpmnContextMenu.ts`: target classification (element,
  label owner, multi-selection, canvas), per-type entry builder with ids,
  labels, icons, shortcuts, checked state, disabled reasons and submenus, plus
  action handlers calling `bpmnEditorControls.ts` helpers. `bpmnEditorControls.ts`
  gains the bpmn-js state readers/actions (clipboard emptiness, delete/lane/
  replace availability, collapse, append, clipboard, link open/remove, popup
  replace, select all) and exposes popover openers for Size/Link to the toolbar.
<!-- lint-docs-ignore-end -->
- `BpmnApp.tsx` adds one `contextmenu` listener on `.bpmn-panel-canvas` (not
  the whole document), resolves `.djs-element[data-element-id]` through the
  element registry, ignores editable/search/popup targets, prevents default
  only on the canvas, selects an unselected target if needed and opens the
  menu with `restoreFocus: () => canvas.focus()`. `BpmnToolbar.tsx` continues
  to own the Size/Link popover state and supplies the opener callbacks; no
  duplicate forms.
- Icons use Phosphor Duotone via the existing `createIcon` map
  (`scripts/generate-phosphor-chrome-icons.js` → `phosphorIcons.ts`): Cut
  `screen-cut`, Copy `copy`, Paste `clippy`, Duplicate `duplicate`
  (`copy-simple`, new mapping), Rename/Edit text `edit`, Change type/flow type
  `arrow-swap`, Append `add`, Add text annotation `note`, Color `paintcan`,
  Link `link`, Edit link `edit`, Open link `link-external`, Remove link
  `link-break` (new mapping), Size `resize`, Delete `trash`, Collapse/Expand
  `collapse-all`/`expand-all`, Add lane above/below
  `rows-plus-top`/`rows-plus-bottom`, Divide lanes `rows`, Align `align-left`,
  Distribute `distribute-horizontal`/`distribute-vertical`, Space evenly
  `space-evenly-horizontal`/`space-evenly-vertical`, Select all `select-all`
  (`selection-all`, new mapping), Move to origin `move-origin`, Fit `fit`,
  Reset zoom `zoom`. Missing names still fall back to the codicon/gap set.
  Shortcuts use `formatShortcut` per OS. The tracked mockup inlines the same
  Phosphor Duotone SVGs; Change type keeps bpmn-js's own popup glyphs.
- Menu is keyboard reachable and screen-reader named (`role="menu"`, label
  e.g. “Task actions”, “Canvas actions”); disabled items expose their reason;
  destructive Delete / Remove link use the shared danger style.

## Out of scope

- OS clipboard exchange of BPMN XML fragments across diagrams/apps; only the
  bpmn-js diagram clipboard is used.
- A custom Flow replacement catalogue or properties panel; Change type uses the
  stock bpmn-js replace popup.
- New BPMN modeling features not already in bpmn-js (for example connect-drag
  from the menu, boundary-event creation from the menu, bendpoint editing,
  conditional-expression editor).
- Changes to bpmn-js palette, context pad, popup menu, search pad or direct
  editing internals beyond the existing Flow styling.
- Harness documentation, DESIGN/ABSTRACTIONS/RECIPES/TESTING/ACCEPTANCE or
  DESIGN-TOKENS generator updates; those are owned by another session. The
  generated spec/manifest/checklist files for this feature are kept.
- Undo/redo, zoom controls or search in the canvas context menu (already in the
  toolbar and keyboard shortcuts).

## Testing

<!-- lint-docs-ignore-start -->
- Layer: Jest pure model tests in
  `src/__tests__/webview/panels/bpmnContextMenu.test.ts` for every shape type,
  multi-selection, label owner resolution, canvas menu, availability/rules,
  disabled reasons, danger placement, submenu contents and shortcut labels;
  extend `bpmnEditorControls.test.ts` for the new state readers/actions and
  `bpmnPanel.test.tsx` for the DOM listener (native menu suppression only on
  canvas, right-click selection, label resolution, action dispatch, popover
  openers).
<!-- lint-docs-ignore-end -->
- Layer: Playwright browser harness `src/__tests__/playwright/bpmn-panel.spec.ts`
  on the real bpmn-js modeler for Cut/Copy/Paste/Duplicate/Delete + undo,
  Rename direct editing, Change type replace popup, Append/lane/collapse,
  Color swatches and submenu, Link edit/open/remove, Size popover reuse,
  multi-selection align/distribute/space evenly, canvas menu, keyboard
  navigation/Escape/focus return, label right-click and light/dark rendering.
- Acceptance: fill each checklist row, capture fresh screenshots under
  `specs/191-bpmn-context-menu/acceptance/bpmn-context-menu/` <!-- lint-docs-ignore --> (light, plus dark for color/menu
  theme coverage) and run
  `npm run acceptance:verify -- specs/191-bpmn-context-menu/acceptance/bpmn-context-menu.md`.
- Gate: `npm run gate` (includes build:debug, lint:all, Jest, Playwright smoke,
  E2E smoke and test:visual for webview changes).

## Files

<!-- lint-docs-ignore-start -->
| File | Role |
| --- | --- |
| `specs/191-bpmn-context-menu/bpmn-context-menu.html` | Tracked design mockup with ten menu frames. |
| `src/webview/bpmn-panel/bpmnContextMenu.ts` | Pure target classifier and context-menu entry builder for all element types, multi-selection and canvas. |
| `src/webview/bpmn-panel/bpmnEditorControls.ts` | bpmn-js state readers/actions for clipboard, delete, collapse, lanes, append, replace popup, select all, link open/remove. |
| `src/webview/bpmn-panel/bpmnLinks.ts` | Element link posting helper reused by the toolbar and context menu. |
| `src/webview/bpmn-panel/bpmnResize.ts` | Expanded/horizontal/lane/event-definition classification helpers mirroring bpmn-js DiUtil. |
| `src/webview/bpmn-panel/BpmnApp.tsx` | Canvas `contextmenu` listener, target resolution, selection, menu open with focus restore, popover opener wiring. |
| `src/webview/bpmn-panel/BpmnToolbar.tsx` | Shared popover openers for Size and Link from the context menu. |
| `src/webview/core/uiDomOverlays.ts` | Optional `swatch` on `MenuItemEntry` and DOM menu rendering. |
| `src/webview/core/uiDomContextMenu.ts` | Render optional swatch on context-menu items. |
| `src/webview/core/uiDomButtons.ts` | Shared `createMenuIcon` and `createSwatch` DOM helpers. |
| `src/webview/components/Menu.tsx` | React menu item swatch parity. |
| `src/webview/shared/ui/menu.css` | Token-styled `ui-menu-swatch` class. |
| `scripts/generate-phosphor-chrome-icons.js` / `src/webview/icons/phosphorIcons.ts` | Add `duplicate`, `link-break` and `select-all` Phosphor Duotone chrome icon mappings, then regenerate. |
| `src/__tests__/webview/panels/bpmnContextMenu.test.ts` | Pure menu model tests for every shape type/menu surface. |
| `src/__tests__/webview/panels/bpmnEditorControls.test.ts` | New action/state reader tests with fake modeler. |
| `src/__tests__/webview/panels/bpmnPanel.test.tsx` | DOM listener, native-menu suppression, selection/label/popover tests. |
| `src/__tests__/playwright/bpmn-panel.spec.ts` | Real bpmn-js browser coverage for the menus and actions. |
| `src/__tests__/playwright/harness/bpmn-panel.html` | All-types BPMN fixture (`#types`) for every element family menu. |
| `specs/191-bpmn-context-menu/acceptance/bpmn-context-menu.md` | Frame checklist and evidence rows for the ten frames. |
| `specs/191-bpmn-context-menu/acceptance/bpmn-context-menu/*.png` | Fresh rendered screenshots captured for acceptance. |
<!-- lint-docs-ignore-end -->
