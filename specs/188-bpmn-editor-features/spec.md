# Feature Specification: bpmn-editor-features

**Spec**: `188-bpmn-editor-features`
**Mockup**: `(manual)`
**Created**: 2026-12-20
**Status**: Implemented (2026-12-20)
**Workflow**: spec-kit

## Sections

- Understanding
- Problem
- User scenarios
- Current state and feasibility
- Popular extension coverage
- Proposed scope
- Requirements
- Clarifications
- Acceptance criteria
- Frame requirements
- Decisions
- Behaviour
- Design
- Out of scope
- Testing
- Files

## Understanding

The owner wanted the BPMN panel to expose the editing capabilities the installed
bpmn-js engine already supports — alignment, distribution, equal spacing,
resize, numeric sizing, move-to-origin, colors and clickable element links — as
visible Flow controls, with the heavier popular extension-backed features
recorded as a deliberate later-phase map instead of shipped now.

- **Goal**: ship the Phase 1 BPMN editor controls (layout, resize, color, links) with visible toolbar controls, Flow-styled menus, themed colors in light and dark mode, and a feasibility map for the heavier popular extensions.
- **Scope**: `src/webview/bpmn-panel/` controls and menus, BPMN color and theme styles, the element-link extension with round-trip and preview rendering, Jest and Playwright coverage, and the spec's frame requirements.
- **Assumptions / exclusions**: built on the installed bpmn-js 18.31.1 without adding heavy extensions; minimap, token simulation, linting, properties panel, comments and templates stay future phases.
- **Confirmed paraphrase**: make the BPMN editor visibly capable using the installed engine first, and record the extension-backed features as a deliberate later map.

## Problem

The BPMN panel (`src/webview/bpmn-panel/BpmnApp.tsx`) mounts the stock
`bpmn-js` 18.31.1 `Modeler` in both file and block modes. The engine already
supports palette editing, context-pad actions, replace menus, keyboard
shortcuts, grid snapping and multi-select align/distribute, but Flow exposes
almost none of it as visible controls. Users cannot see alignment, distribution,
equal spacing, task/event resizing, numeric sizing, move-to-origin, colors or
clickable element links. The stock dark stylesheet also overrides every shape
fill and stroke with `!important`, hiding any custom color in dark mode.

Popular BPMN extensions such as `bpmn-js-color-picker`,
`bpmn-js-task-resize`, `@bpmn-io/align-to-origin`, `diagram-js-minimap`,
`bpmn-js-create-append-anything`, `bpmn-js-properties-panel`,
`bpmn-js-token-simulation`, `bpmn-js-bpmnlint`, `bpmn-js-embedded-comments`
and `bpmn-js-element-templates` define the baseline users expect from a BPMN
editor. This spec inventories that ecosystem, ships the high-value layout,
color, link and resize capabilities in Phase 1 with the installed engine, and
records the heavier extension-backed features as explicit later phases.

## User scenarios

- As a BPMN modeler, I want to align, distribute, equal-space and resize
  tasks, sub-processes and events from one visible toolbar so I can lay out a
  clean process without memorizing context-pad popups.
- As a BPMN modeler, I want to color elements and keep those colors in light
  and dark themes and in saved previews.
- As a BPMN modeler, I want to attach a URL or workspace note to an element,
  see it as a badge, and open it from the editor.
- As a BPMN modeler, I want undo/redo, zoom, fit, grid snapping and search
  visibly available while existing bpmn-js palette, context pad, space tool and
  link events keep working.
- As the owner, I want a clear feasibility map of popular BPMN extensions so
  later dependency decisions (minimap, token simulation, linting, properties,
  searchable create/append, comments, templates) are deliberate.

## Current state and feasibility

Verified against `node_modules/bpmn-js@18.31.1` and the current BPMN panel.

| Feature | What exists today | What can be implemented | Phase |
| --- | --- | --- | --- |
| Align | `align-elements` module; multi-select context pad popup; six directions (left, center, right, top, middle, bottom). Rules accept two or more alignable shapes and ignore connections, labels and boundary hosts; lanes are excluded by the bpmn-js editor action. | Visible Flow align group with rule-driven enabled state, tooltips, one undo step. | Phase 1 |
| Distribute | `distribute-elements` module; same context pad popup; horizontal and vertical. Rules require three or more eligible elements and exclude flows, associations, lanes, boundary events, data associations, annotations and labels. | Visible Flow distribute buttons with rule-driven enablement. | Phase 1 |
| Equal spacing | Stock distribute evenly spaces element centers/ranges; no edge-gap spacing action. The Space tool (palette, `S`) adds or removes canvas space. | Flow "Space evenly" horizontal/vertical actions that keep outer shapes fixed and create equal edge-to-edge gaps for three or more eligible shapes, plus keep the stock Space tool. | Phase 1 |
| Move to origin | `BpmnEditorActions` already registers `moveToOrigin`, but no UI exposes it. | Toolbar Move to origin button calling the bpmn-js action; one undo step. | Phase 1 |
| Resize | Stock `ResizeModule` resizes only expanded sub-processes, lanes, participants, text annotations, groups and labels. Tasks, call activities, collapsed sub-processes and events are not resizable. | Flow rule provider enabling task/call-activity/sub-process resize with a 100 x 80 minimum and event resize with a 36 x 36 square minimum; existing resizable types keep stock rules. | Phase 1 |
| Numeric size | No size input; resizing is pointer-only for stock shapes. | Size popover for one resizable shape with Width/Height fields, validation, Apply and live values. | Phase 1 |
| Color | `modeling.setColor(elements, { fill, stroke })` and the `setColor` editor action exist; no color UI. Dark CSS masks custom colors. | Curated palette, reset, mixed-selection state, readable light/dark rendering and DI round-trip. | Phase 1 |
| Element links | No hyperlink concept in BPMN or bpmn-js. BPMN `extensionElements` can carry one; Flow already validates and opens external/file links in the Markdown editor. | One Flow-owned link per element stored in a BPMN extension element, link popover, editor-only canvas badge and host opening. | Phase 1 (Flow extension) |
| BPMN link events | Intermediate link catch/throw events are already in the replace menu. | No new work; keep distinct from element links and verify. | Already available |
| Palette, context pad, replace menu | Events, gateways, tasks, data objects/stores, sub-processes, pools, lanes, groups, annotations, sequence/message flows, associations and data associations are available. | No engine change; preserve and verify. | Already available |
| Space tool | bpmn-js palette tool and `S` shortcut add/remove canvas space. | Preserve; expose in test coverage and toolbar help if useful. | Already available |
| Grid snapping, undo/redo, zoom, fit, search | Active 10 px grid with Ctrl/Cmd bypass; `commandStack`, `canvas.zoom`, `stepZoom`, `zoom('fit-viewport')`, `searchPad`, `bpmnSearch`; keyboard shortcuts already work. | Toolbar buttons, live undo/redo state, zoom readout, Fit, grid toggle and Search entry. | Phase 1 |
| Properties panel | BPMN properties exist in the model; UI requires the separate `bpmn-js-properties-panel` dependency and optionally Camunda/Zeebe moddle extensions. | Not in Phase 1; separate dependency decision. | Later (ADR) |
| Minimap | Requires the separate `diagram-js-minimap` dependency. | Not in Phase 1; separate dependency decision. | Later (ADR) |
| Token simulation | Requires the separate `bpmn-js-token-simulation` dependency. | Not in Phase 1; separate dependency decision. | Later (ADR) |
| BPMN linting | Requires `bpmn-js-bpmnlint` plus `bpmnlint` rules and compact lint config. | Not in Phase 1; separate dependency decision. | Later (ADR) |
| Create/append anything | Requires `bpmn-js-create-append-anything` dependency for searchable create/append/replace menus and `N`/`A` shortcuts. | Not in Phase 1; candidate Phase 2 extension. | Later (ADR) |
| Embedded comments | Requires `bpmn-js-embedded-comments`; stores author/comment data in `bpmn:documentation` with `textFormat="text/x-comments"`. | Not in Phase 1; candidate Phase 2 extension. | Later (ADR) |
| Element templates | Requires `bpmn-js-element-templates` plus template source configuration. | Not in Phase 1; candidate Phase 2 extension with properties panel. | Later (ADR) |

## Popular extension coverage

This matrix makes the ecosystem coverage explicit so no popular capability is
silently omitted from the plan.

| Popular extension or capability | Covered in Phase 1 | Follow-up |
| --- | --- | --- |
| `bpmn-js-color-picker` / BPMN in Color | Flow color popover, reset, DI color persistence and theme-safe rendering (FR-008). | Optional custom hex picker or context-pad color entry. |
| `bpmn-js-task-resize` | Flow-owned resize rules for tasks, call activities, sub-processes and events, with minimum and square-event constraints (FR-006), plus numeric size controls (FR-007). | No external dependency needed. |
| `@bpmn-io/align-to-origin` | Flow Move to origin action reusing bpmn-js `moveToOrigin` (FR-005). | Optional auto-align on save setting. |
| Alignment and distribution (built-in bpmn-js) | Flow align/distribute toolbar controls (FR-002, FR-003) plus equal edge-gap spacing and Space tool (FR-004, FR-012). | Optional alignment guides. |
| `diagram-js-minimap` | Not included; minimap toggle and viewport navigation are catalogued. | Dependency ADR, then `minimap` module with Flow theme styling. |
| `bpmn-js-create-append-anything` | Not included; existing palette/context pad/replace menu stay intact. | Dependency ADR, then searchable create/append/replace menus and `N`/`A` shortcuts. |
| `bpmn-js-properties-panel` | Not included; element link and color controls cover the common editable properties only. | Dependency ADR, then generic and Camunda/Zeebe property tabs. |
| `bpmn-js-token-simulation` | Not included. | Dependency ADR, then play/pause/step/reset and speed controls in the BPMN panel. |
| `bpmn-js-bpmnlint` / `bpmnlint` | Not included. | Dependency ADR, compact lint config and an issues list/overlay. |
| `bpmn-js-embedded-comments` | Not included; element links are stored separately in extension elements. | Dependency ADR, or a Flow-owned comment format decision. |
| `bpmn-js-element-templates` | Not included. | Dependency ADR, template catalog and apply/create integration. |

## Proposed scope

Phase 1 adds five frames, all reachable from one Flow toolbar row directly
under the `PanelShell` header and above the canvas:

1. **BPMN selection toolbar** — align, distribute, equal spacing, move to origin, color, size and link entries with rule-based enablement.
2. **BPMN color and theme** — curated color palette, reset, mixed-selection state and theme-safe custom colors.
3. **BPMN element links** — URL or workspace file links on one selected element, with validation, badge and host opening.
4. **BPMN resize and spacing** — task/call-activity/sub-process/event resize handles, numeric size popover and equal-gap spacing behavior.
5. **BPMN canvas controls** — undo, redo, zoom controls, Fit, grid snapping toggle and search entry.

The existing bpmn-js palette, context pad, replace menu, search pad, space tool
and keyboard shortcuts stay as they are. The toolbar complements them; it does
not replace or restyle their internals.

Decisions to confirm before implementation:

- Should element links open both URLs and workspace files, or URLs only? The
  proposed default is both, reusing Flow's existing file-link resolution.
- Is the curated color palette enough for Phase 1, or must it include arbitrary
  color pickers? The proposed default is presets plus reset.
- Should event resizing enforce a square aspect ratio? The proposed default is
  yes, with a 36 x 36 minimum, because BPMN events are drawn as circles.
- Should equal spacing derive the gap from the current outer span (proposed
  default) or use a fixed px gap entered in the toolbar?

## Requirements

- **FR-001 Toolbar**: One Flow toolbar row sits directly under the `PanelShell`
  header and above the canvas. It exposes canvas controls and selection
  controls, updates from selection changes, undo/redo, element deletion and
  external XML imports, keeps ineligible controls visible but disabled with a
  reason, and never covers bpmn-js palette, context pad, popup menu or search
  pad.
- **FR-002 Alignment**: Align left, center, right, top, middle and bottom for
  two or more alignable shapes using bpmn-js align rules and one undoable
  command; connections, labels, boundary hosts and ineligible selections are
  excluded and disabling is explained.
- **FR-003 Distribution**: Distribute horizontally and vertically for three or
  more eligible elements using bpmn-js distribute rules; flows, associations,
  lanes, boundary events, data associations, annotations and labels are
  excluded and disabling is explained.
- **FR-004 Equal spacing**: Space evenly horizontally and vertically for three
  or more eligible shapes, keeping the outermost shapes fixed and giving
  adjacent shapes equal edge-to-edge gaps in one undoable command; positions
  respect grid snapping when it is enabled.
- **FR-005 Move to origin**: Move all movable top-level diagram elements so the
  diagram origin starts at coordinate (0, 0), reusing bpmn-js `moveToOrigin`
  behavior in one undoable command, disabled when no movable element exists.
- **FR-006 Resize rules**: Enable resize handles for all task types, call
  activities, collapsed and expanded sub-processes with a minimum 100 x 80
  size, and for events with a minimum 36 x 36 size and locked square aspect
  ratio. Existing stock resize support for lanes, participants, text
  annotations, groups and labels remains unchanged. Resizes are grid-snapped
  when snapping is on and undoable.
- **FR-007 Numeric size**: A Size popover for one selected resizable shape
  shows Width and Height in pixels, enforces its minimum and event-square
  constraints, applies the resize in one undoable command, keeps values in
  sync after canvas resize, undo/redo and external import, and is disabled with
  a reason for unsupported or multi-selections.
- **FR-008 Color**: A curated palette popover offers Default reset plus six
  fill/stroke pairs. Shapes receive fill and stroke, connections stroke only,
  labels follow stroke with readable contrast. Mixed selections show no
  current swatch; applying or resetting is one undoable command. Colors persist
  in BPMN DI through save, external import, block Apply to note and note SVG
  preview, render unchanged in light and dark themes, and preserve existing
  DI colors on open.
- **FR-009 Element link editing and storage**: A Link popover for one selected
  non-label element accepts `http://`, `https://`, `mailto:` or a workspace path
  relative to the diagram file or workspace root with optional `#anchor` for
  Markdown targets, validates unsafe schemes inline, supports Save, Open,
  Remove and empty-save removal, and stores one link as a Flow extension
  element in `bpmn:extensionElements` while preserving documentation and other
  extensions.
- **FR-010 Element link badge and host opening**: Every linked element shows an
  editor-only native button badge with an accessible name and target tooltip;
  clicking or activating it opens external URLs in the browser and workspace
  paths in VS Code using existing Flow resolution, missing-file warning and
  unsafe-scheme rejection. Badges are absent from saved SVG previews, and
  native BPMN link events remain available in the replace menu.
- **FR-011 Canvas controls**: The toolbar provides Undo and Redo with live
  command-stack state, Zoom out, percentage readout, Zoom in and Fit synced
  with wheel and keyboard zoom (readout resets to 100%), a default-on grid
  snapping toggle that explains the Ctrl/Cmd bypass, and a Search entry that
  opens the existing bpmn-js search pad.
- **FR-012 Existing authoring and styling**: Existing bpmn-js palette, context
  pad, replace menu, search pad, space tool, stock resizing, keyboard shortcuts
  and BPMN link events remain reachable and functional; bpmn-js palette,
  context pad, popup, search pad, overlay and direct-editing chrome receive
  matching light and dark Flow styling; link badges and toolbar chrome stay
  editor-only.
- **FR-013 Accessibility and focus**: Every toolbar control is a native button
  with an accessible name, visible focus ring and tooltip; popovers close on
  Escape and outside click and return focus to their trigger; the toolbar wraps
  at narrow widths without hiding features or covering canvas chrome; canvas
  shortcuts do not fire while focus is in popover fields, search pad or inline
  label editing.
- **FR-014 Document sync and error handling**: Every edit uses bpmn-js commands
  so file mode reports changes through the existing dirty/save contract and
  block mode includes them in Apply to note. External XML updates import in
  place without recreating the modeler and resync selection, toolbar, size,
  color, link and badge state; failures use existing `InlineError` handling and
  previews remain static light renders.

## Clarifications

- Element link metadata uses a Flow-owned BPMN extension element; third-party
  BPMN tools may ignore or strip it, as with any BPMN extension element.
- Native BPMN link events (intermediate catch/throw) already exist in the
  replace menu and are distinct from the new Flow element links.
- The unmaintained `bpmn-js-task-resize` dependency is not added; Phase 1
  implements equivalent resize rules as a small Flow bpmn-js module using the
  installed engine.
- Popular extensions requiring new runtime dependencies stay catalogued under
  Later (ADR) and are not silently dropped.

## Acceptance criteria

- **AC-001** (FR-001): The toolbar renders under the panel header in file and block modes, exposes enabled/disabled states with reasons, and updates after selection changes, undo/redo, deletion and external XML update.
- **AC-002** (FR-002): Selecting two or more alignable shapes aligns them left, center, right, top, middle and bottom with correct bounds, one undo step, and disables the group with a reason for ineligible selections.
- **AC-003** (FR-003): Selecting three or more eligible elements distributes them horizontally and vertically, disables with a reason for invalid mixes, and each action is one undo step.
- **AC-004** (FR-004): Space evenly horizontal/vertical keeps the first and last eligible shapes fixed, produces equal edge gaps between adjacent shapes, respects grid snapping, and disables for ineligible selections.
- **AC-005** (FR-005): Move to origin shifts top-level diagram elements so the diagram starts at (0, 0), is one undo step, and disables when no movable element exists.
- **AC-006** (FR-006): Resize handles appear for tasks, call activities, collapsed/expanded sub-processes and events; 100 x 80 activity minimum, 36 x 36 event minimum and square events are enforced; stock resizable types still resize; snapping and undo work.
- **AC-007** (FR-007): Size popover shows live Width/Height, rejects below-minimum or non-square event values, applies one undoable resize, updates after canvas resize/undo/import, and disables with a reason for unsupported or multi-selections.
- **AC-008** (FR-008): Palette swatches color shapes, connections and labels correctly; Default clears colors; mixed selections show no current swatch; colors survive save, import, Apply to note, preview and both themes, and existing DI colors show on open.
- **AC-009** (FR-009): Link popover validates accepted targets, rejects unsafe schemes inline, saves/opens/removes links, stores one Flow extension preserving documentation and other extensions, and survives save, external update and Apply to note.
- **AC-010** (FR-010): Linked elements show accessible editor-only badges; host opens external URLs and workspace paths with correct resolution, missing-file warning and unsafe-scheme rejection; badges are absent from previews; BPMN link events remain in the replace menu.
- **AC-011** (FR-011): Undo/Redo states, Zoom in/out/readout/Fit, grid toggle state and Ctrl/Cmd bypass hint, search pad opening and keyboard zoom sync all behave correctly.
- **AC-012** (FR-012): Existing palette, context pad, replace menu, search pad, space tool, stock resizing and link events still work; bpmn-js widgets and new chrome render in light and dark themes; link badges and toolbar are absent from saved previews.
- **AC-013** (FR-013): Keyboard and screen-reader checks confirm accessible names, focus rings, Escape/outside-click popover close with focus return, wrapping at narrow width, and no shortcut interception in inputs or inline label editing.
- **AC-014** (FR-014): File mode marks the document dirty and saves changes, block mode includes them in XML and SVG on Apply, external XML updates preserve the modeler and resync all controls and overlays, and error/preview contracts still hold.

## Frame requirements

### BPMN selection toolbar

Mockup frame: `bpmn-selection-toolbar`

Required elements from the proposed frame:

- **One Flow toolbar row** — A compact toolbar row sits directly under the `PanelShell` header and above the canvas. It is always visible and never covers the bpmn-js palette, context pad, popup menu or search pad.
- **Arrange group** — Align left, center, right, top, middle and bottom; Distribute horizontally and vertically; Space evenly horizontally and vertically; and Move to origin. Every action follows bpmn-js or Flow rules, stays visible but disabled with a reason when ineligible, and acts in one undoable command.
- **Selection actions** — Color opens the palette for any non-empty selection; Size opens the size popover for exactly one resizable shape; Link opens the link popover for exactly one non-label element. Unavailable actions explain why in their tooltip.
- **Selection state stays in sync** — Alignment, distribution, spacing, origin, color, size and link states update on selection changes, undo/redo, external XML updates and element deletion. Toolbar controls are native buttons with accessible names, focus rings and tooltips, and selection changes never steal focus.

Production mapping and design decisions: Mount the toolbar inside the existing
BPMN panel body above `.bpmn-panel-canvas`; keep bpmn-js's built-in multi-select
context pad alignment entry. Drive actions through bpmn-js services
(`alignElements`, `distributeElements`, `editorActions`, `modeling`,
`selection`, `rules`) and listen to `selection.changed`, `commandStack.changed`
and `elements.changed`. Equal spacing is a Flow helper that computes equal edge
gaps for the outermost fixed shapes and moves intermediate shapes with
`modeling.moveElements` in one command. Move to origin invokes the existing
`moveToOrigin` editor action.

### BPMN color and theme

Mockup frame: `bpmn-color-and-theme`

Required elements from the proposed frame:

- **Curated palette popover** — A small grid of stable fill-and-stroke pairs: Default reset, Blue, Green, Amber, Red, Violet and Slate. Each swatch has an accessible color name, a checked or pressed state for the selection, and a visible focus ring. Colors apply to all selected elements in one undoable command.
- **Shape, connection and label behavior** — Shapes receive fill and stroke, connections receive stroke only, and labels follow the stroke color through bpmn-js. Labels keep readable contrast on every preset. Default resets fill and stroke to the BPMN default.
- **Mixed and no selection states** — With no selection the Color button is disabled with a reason. With a mixed selection no swatch is marked current; choosing a swatch applies it to the whole selection. The popover closes on Escape or outside click and returns focus to its trigger.
- **Custom colors survive theme and export** — Explicit colors are stored through bpmn-js DI color attributes, round-trip through save, external import, block Apply to note and the note SVG preview. In light and dark Flow themes explicit colors render unchanged; only uncolored elements use the theme defaults. The off-screen preview stays light.
- **Existing XML colors are honored** — Files that already carry BPMN DI colors show those colors when opened and preselect the matching swatch when one exists.

Production mapping and design decisions: Keep palette choices in one pure module
with hex values so XML and previews are theme-independent. Apply through
`modeling.setColor`; reset by clearing fill and stroke. Update
`src/webview/bpmn-panel/bpmn-dark.css` so theme overrides skip elements with
explicit colors, without changing saved XML or exported SVG.

### BPMN element links

Mockup frame: `bpmn-element-links`

Required elements from the proposed frame:

- **Link editor popover** — With one element selected, the Link button opens a popover containing a link field, Save, Open (when a link exists) and Remove (when a link exists). The field accepts `http://`, `https://`, `mailto:` or a workspace path relative to the diagram file or workspace root, with an optional `#anchor` for Markdown targets. Invalid schemes show an inline error and do not save. Saving an empty value removes the link; Escape cancels.
- **Standard BPMN extension storage** — The link is stored as one `<flow:link href="…"/>` child inside the selected element's `bpmn:extensionElements`, using a small Flow moddle descriptor. It preserves existing documentation and other extension elements; the link survives save, external update, block Apply to note and reopening. Third-party BPMN tools may ignore or strip this extension, as with any BPMN extension element.
- **Canvas link badge** — Every linked element gets a small native button badge at its top-right corner. It has an accessible name containing the target, shows the target in its tooltip, and activates to open the link. The badge is editor-only and is not included in saved SVG previews or note renders.
- **Host opens links safely** — External links open in the browser and workspace paths open in VS Code using the same resolution and navigation behavior as Flow's existing external and file links, including missing-file warnings and `#anchor` scrolling. Unsupported schemes are rejected in the webview and again in the host; nothing is executed as a command.
- **Link events remain separate** — BPMN's built-in link catch and throw events stay in the bpmn-js replace menu. The new element link is clearly labeled as an element link, not a BPMN link event.

Production mapping and design decisions: Define the Flow extension descriptor in
`src/webview/bpmn-panel/` and pass it to `BpmnModeler` via `moddleExtensions`.
Read and write links with moddle APIs and `modeling.updateProperties` so every
change goes through the command stack and marks `.bpmn` files dirty. Reuse the
existing `OPEN_EXTERNAL_LINK` and `OPEN_FILE_LINK` message types and refactor
the shared open logic so panel and custom-editor host endpoints can call it
with the diagram document as the base path. Add overlays through bpmn-js
`overlays` and keep them in sync on import and element changes.

### BPMN resize and spacing

Mockup frame: `bpmn-resize-and-spacing`

Required elements from the proposed frame:

- **Activity and event resize** — Selected tasks, call activities, collapsed/expanded sub-processes and events show bpmn-js resize handles. Activities enforce a minimum 100 x 80 size; events enforce a minimum 36 x 36 and stay square. Existing stock resizable elements (lanes, participants, expanded sub-processes, text annotations, groups and labels) keep their native resize behavior.
- **Numeric size popover** — The Size button is enabled for exactly one resizable shape and opens Width and Height fields in pixels with minimum validation and Apply. Values update from canvas resizing, undo/redo and external imports; event height follows width; unsupported or multi-selections show a disabled reason.
- **Equal edge-gap spacing** — Space evenly horizontally and vertically keeps the first and last eligible shapes fixed and places the intermediate shapes with equal edge-to-edge gaps, rounded to the 10 px grid when snapping is enabled. The result is one undoable move and ineligible mixes (fewer than three shapes, flows, associations, lanes, boundary events, annotations or labels) are disabled with a reason.
- **Grid, snapping and space tool intact** — Drag resizing respects the active 10 px grid and Ctrl/Cmd bypass; the existing palette Space tool remains available for adding or removing space around shapes.

Production mapping and design decisions: Add a small Flow bpmn-js module
(Flow rule provider at priority 1500 for `shape.resize` plus a resize-start
constraint for event aspect ratio) to the existing `Modeler` through
`additionalModules`; do not add the unmaintained `bpmn-js-task-resize` package.
The Size popover uses `modeling.resizeShape` with the same constraints. The
equal-spacing helper lives in Flow controls, computes gaps from the selection's
outer bounds, and calls `modeling.moveElements` once.

### BPMN canvas controls

Mockup frame: `bpmn-canvas-controls`

Required elements from the proposed frame:

- **History controls** — Undo and Redo buttons with live enabled state from `commandStack.canUndo()` and `canRedo()`, accessible labels and shortcut tooltips (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Y`).
- **Zoom cluster** — Zoom out, current zoom percentage readout, Zoom in and Fit buttons. The readout updates after toolbar, wheel and keyboard zoom, acts as reset to 100%, and Fit frames the diagram with `fit-viewport`.
- **Grid snapping toggle** — A pressed-state toggle for the 10 px grid, default on. Its tooltip explains that holding Ctrl or Cmd while dragging temporarily bypasses snapping.
- **Search entry** — A Search button opens the existing bpmn-js search pad; `Ctrl/Cmd+F` continues to work. Search pad, palette, popup menu and context pad receive matching light and dark Flow styles.
- **No shortcut or focus theft** — Toolbar buttons do not intercept bpmn-js keyboard shortcuts while the canvas is active, and canvas shortcuts do not fire while focus is in the link field, size field, color popover, search pad or inline label editor.

Production mapping and design decisions: Use `commandStack`, `canvas`,
`zoomScroll`, `gridSnapping`, `editorActions` and the existing `bpmnSearch`
provider; no second search or zoom implementation. Mirror the existing Flow
canvas-control conventions (Zoom out, percentage, Zoom in, Fit) where they fit
the toolbar row, and use Phosphor icons through shared Flow components.

## Decisions

- **No new dependencies in Phase 1.** Everything uses bpmn-js 18.31.1 services,
  moddle, React and existing Flow components. Minimap, token simulation, BPMN
  lint, properties panel, create/append anything, embedded comments and
  element templates stay out until a dependency ADR exists.
- **Reimplement task/event resize rules instead of adopting an old plugin.**
  `bpmn-js-task-resize` is a small 2021 rule-provider package with a `*`
  bpmn-js peer requirement; Flow adds its own typed module with the same
  activity minimums, event resize and a square aspect constraint.
- **One Flow toolbar, stock editor underneath.** The toolbar is a Flow chrome
  row above the canvas; bpmn-js palette, context pad, replace menu, space tool
  and search pad keep their native behavior and accessibility.
- **Rules stay in bpmn-js.** Alignment, distribution, colors, resizing and grid
  snapping execute through bpmn-js services so rules, undo/redo and document
  sync remain consistent with context-pad actions. Equal spacing is the only
  Flow-owned geometry helper and uses a single `modeling.moveElements` call.
- **Color palette is fixed and theme-independent.** Presets use explicit hex
  values in saved BPMN DI; dark/light theming only changes how uncolored
  elements render. No Flow-only XML is written for colors.
- **Element links use a BPMN extension element.** The persisted
  `<flow:link>` extension is a format change, so update or add an ADR covering
  the Flow BPMN link namespace before implementation. BPMN's native link events
  remain untouched.
- **Reuse existing link navigation.** The host reuses the validated external and
  file link behavior already used by the Markdown editor, with the diagram
  document as the base for relative paths. No new host command execution path.
- **No preview changes.** Link badges and toolbar chrome are editor-only;
  previews and exported SVG remain static, light renders with custom colors
  and resized geometry preserved.

## Behaviour

| Trigger | Result |
| --- | --- |
| Open an existing diagram with colors, links or custom sizes | Colors render from BPMN DI in both themes; existing links are readable in the popover and get canvas badges; custom task/event sizes render as stored. |
| Select one shape or connection | Selection group enables Color; Size enables for one resizable shape; Link enables for one non-label element; arrange actions stay visible but disabled with reasons. |
| Select two or more alignable shapes | Align buttons enable when bpmn-js rules allow; choosing one aligns the selection in one undoable command. |
| Select three or more eligible elements | Distribute horizontal/vertical and Space evenly horizontal/vertical enable; ineligible mixes (flows, lanes, annotations, labels) disable them with a reason. |
| Click Space evenly horizontal/vertical | Outer shapes stay fixed, intermediate shapes get equal edge gaps, positions respect grid snapping, and undo restores the prior layout in one step. |
| Click Move to origin | Top-level movable elements shift so diagram bounds start at (0, 0) in one undoable command. |
| Resize a task, call activity, sub-process or event by handles | Shape resizes within minimum constraints; events stay square; grid snapping and Ctrl/Cmd bypass apply; undo restores bounds in one step. |
| Open Size for one resizable shape | Width/Height fields show live values, validate minimum/square constraints, Apply resizes in one undoable command, and values update after canvas resize, undo/redo or import. |
| Choose a color swatch | Fill and stroke apply to all selected shapes, stroke to connections, label color follows stroke; file becomes dirty in file mode and changes are included on Apply to note in block mode. |
| Choose Default | Fill and stroke clear for the selection; the element returns to the theme default in the editor and the stock light default in preview/export. |
| Switch light/dark theme | Toolbar follows Flow tokens; uncolored shapes follow the theme; explicitly colored shapes keep their chosen colors; saved preview stays light. |
| Save a valid link | One link value is stored in the element's extension elements, saved and reported like any other edit; badge appears. |
| Save an invalid or empty link | Invalid scheme shows an inline error and keeps the popover open; empty value removes an existing link. |
| Open a link from badge or popover | External URL opens in the browser; workspace path resolves relative to the diagram file then workspace root and opens in VS Code; missing target shows a warning. |
| Click Undo or Redo | Command stack steps back or forward; toolbar enabled state, size values, selection-derived controls and overlays update. |
| Click Zoom in/out, readout or Fit | Canvas zoom changes; readout stays in sync with wheel and keyboard zoom; readout click resets to 100%; Fit frames the diagram. |
| Toggle Grid snapping | Grid snapping on/off state changes; tooltip keeps the Ctrl/Cmd bypass hint. |
| Click Search or press Ctrl/Cmd+F | Existing bpmn-js search pad opens and finds labels or IDs; toolbar does not duplicate search results. |
| External XML update or undo/redo | Selection, toolbar states, color preselect, size values, link field and link badges refresh without recreating the modeler or reloading the webview. |
| Use replacement menu link events or space tool | Native link catch/throw events and the Space tool still work as before; Flow controls are unaffected. |

## Design

- Reuse shared Flow components (`Button`, `IconButton`, `Popover`, `Tooltip`,
  `InlineError`) and Flow tokens; no hardcoded UI colors beyond the fixed BPMN
  color presets stored as data.
- Toolbar text uses existing `--font-sans`, spacing, radius and focus tokens;
  icon-only buttons use Phosphor Duotone icons through the shared icon
  component and have accessible names. Group arrange controls, selection
  actions and canvas controls with separators and responsive wrapping.
- The toolbar sits in the `features` CSS layer; bpmn-js widget overrides stay
  in `widgets`/`features` as today.
- `bpmn-dark.css` currently forces stroke, fill, text and marker colors. It must
  stop overriding explicit BPMN DI color values while keeping dark defaults for
  uncolored elements, selected outlines, labels, palette, popup, context pad,
  search pad and direct editing.
- The link badge uses a bpmn-js overlay button with a text alternative and a
  visible focus style. Overlay DOM is removed on element removal and rebuilt
  after import.
- bpmn-js rule providers and `overlays` are configured through
  `Modeler` options (`additionalModules`, `moddleExtensions`) without changing
  the save/export contract: `saveXML({ format: true })` and `saveSVG()` stay the
  single outputs for block Apply to note and previews.

## Out of scope

- Full BPMN properties panel, `bpmn-js-properties-panel`, minimap, token
  simulation, BPMN linting, create/append anything, embedded comments, element
  templates and auto-layout in Phase 1; each dependency-backed extension has a
  Later (ADR) entry above.
- Arbitrary hex color inputs or persistent custom palettes in Phase 1.
- Link targets other than URL, `mailto:` and workspace file paths; command
  URIs, JavaScript URLs and arbitrary shell actions.
- Rendering clickable links or link icons in previews, exported SVG or
  non-Flow BPMN viewers.
- Changes to BPMN XML semantics beyond the optional Flow element-link
  extension; no BPMN execution or engine integration.
- Redesigning bpmn-js palette, context pad, popup menu or replace menu
  internals.
- Export PNG/SVG file commands, templates or a new diagram layout engine.
- Auto-align on save, alignment guides, fixed-gap spacing input or resizing
  data objects/stores beyond the listed activity and event rules.

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?`
- Jest webview: extend `src/__tests__/webview/panels/bpmnPanel.test.tsx` with
  modeler fakes for toolbar state, align/distribute, equal spacing, move to
  origin, resize rules/size popover, color apply/reset, link read/write/remove/
  validation, undo/redo, zoom, grid toggle and search; add pure tests for equal
  spacing geometry, resize constraints and link storage helpers.
- Jest host: cover panel and `.bpmn` custom-editor link opening with the
  diagram as base document, external and file links, missing files and unsafe
  schemes in `src/__tests__/editor/handlers/bpmnHandler.test.ts` and <!-- lint-docs-ignore -->
  `src/__tests__/editor/diagramCustomEditors.test.ts`.
- Playwright: add a real BPMN panel browser harness page and spec covering the
  five frames: toolbar states, alignment geometry, equal spacing, move to
  origin, activity/event resize and size popover, color in light/dark and
  export, link badge and popover, keyboard accessibility, canvas controls and
  existing bpmn-js palette/context pad/space tool/link events.
- Acceptance: fill each checklist row, capture fresh screenshots under
  `specs/188-bpmn-editor-features/acceptance/bpmn-editor-features/` and run
  `npm run acceptance:verify -- specs/188-bpmn-editor-features/acceptance/bpmn-editor-features.md`.
- Gate: `npm run gate` (build, lint, Jest, Playwright smoke, E2E smoke and
  visual for `src/webview/` changes).

## Files

| File | Role |
| --- | --- |
| `src/webview/bpmn-panel/BpmnApp.tsx` | Compose toolbar, modeler modules, selection and overlay state. |
| `src/webview/bpmn-panel/BpmnToolbar.tsx` | Flow toolbar row, arrange controls, color/size/link popovers and canvas controls. |
| `src/webview/bpmn-panel/bpmnEditorControls.ts` | Selection-derived state, equal spacing, resize/size commands, zoom/grid/undo and align/distribute/origin helpers. |
| `src/webview/bpmn-panel/bpmnResize.ts` | bpmn-js additional module: activity/event resize rules and event-square constraints. |
| `src/webview/bpmn-panel/bpmnLinks.ts` | Flow link moddle descriptor, read/write/validation helpers and overlay model. |
| `src/webview/bpmn-panel/bpmn-panel.css` | Toolbar, popover, badge and responsive styles in the Flow layers. |
| `src/webview/bpmn-panel/bpmn-dark.css` | Respect explicit BPMN DI colors and style bpmn-js search/popup/overlay controls in dark mode. |
| `src/editor/handlers/bpmnHandler.ts` <!-- lint-docs-ignore --> | Route block-panel link opening through shared host link helpers. |
| `src/editor/diagramCustomEditors.ts` | Route `.bpmn` file-editor link opening through shared host link helpers. |
| `src/editor/utils/linkNavigation.ts` / `src/editor/handlers/fileHandlers.ts` / `src/editor/utils/pathUtils.ts` | Shared external/file link navigation with a base document. |
| `src/webview/shared/tokens/semantic.css` | Constant BPMN color preset tokens. |
| `src/webview/icons/phosphorIcons.ts` / `scripts/generate-phosphor-chrome-icons.js` | Chrome icons for arrange, resize, undo and color controls. |
| `docs/adr/0026-bpmn-element-links.md` | ADR for the persisted Flow element-link extension. |
| `src/__tests__/webview/panels/bpmnPanel.test.tsx` | Toolbar color popover and existing panel behavior tests. |
| `src/__tests__/webview/panels/bpmnEditorControls.test.ts` | Pure equal-spacing, size/constraint, rule service and selection-state tests. |
| `src/__tests__/webview/panels/bpmnLinks.test.ts` | Link descriptor, validation and extension round-trip tests. |
| `src/__tests__/editor/handlers/bpmnHandler.test.ts` <!-- lint-docs-ignore --> | Block-panel host link routing and unsafe-scheme tests. |
| `src/__tests__/editor/diagramCustomEditors.test.ts` | File-editor host link routing tests. |
| `src/__tests__/playwright/harness/bpmn-panel.html` / `scripts/build-playwright-harness.js` | Real BPMN panel browser harness and build entry. |
| `src/__tests__/playwright/bpmn-panel.spec.ts` | Real browser interaction and frame screenshot coverage. |
| `specs/188-bpmn-editor-features/acceptance/bpmn-editor-features.md` / `specs/188-bpmn-editor-features/acceptance/bpmn-editor-features/` | Frame checklist, evidence and screenshots for the five frames. |
