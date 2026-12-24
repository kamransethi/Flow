# Implementation Plan: bpmn-editor-features

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-20

## Approach

Expose the useful bpmn-js 18.31.1 services through one Flow toolbar row and add
the two missing engine-level pieces as small Flow-owned bpmn-js modules: equal
edge-gap spacing (a helper using one `modeling.moveElements` command) and
activity/event resize rules (a `shape.resize` rule provider plus a square-event
constraint). Reuse bpmn-js align/distribute/moveToOrigin/color/grid/search/zoom
behavior, existing Flow toolbar components and tokens, and the existing host
link navigation rather than adding dependencies or replacing bpmn-js chrome.

## Architecture and contracts

- **Modeler setup:** `BpmnApp` creates the stock `Modeler` with
  `additionalModules` for Flow resize rules and `moddleExtensions` for the Flow
  link namespace. No new runtime dependency; no `bpmn-js-task-resize`.
- **Commands and undo:** Every edit goes through bpmn-js services and the
  command stack (`alignElements`, `distributeElements`, `editorActions`,
  `modeling.setColor`, `modeling.resizeShape`, `modeling.moveElements`,
  `modeling.updateProperties`), preserving file dirty/save reporting and block
  Apply to note. Equal spacing computes gaps from outer bounds and performs one
  move command.
- **Resize module:** A RuleProvider at priority 1500 allows `shape.resize` for
  tasks/activities/sub-processes with a 100 x 80 minimum and for events with a
  36 x 36 minimum; a resize-start/move constraint keeps events square. Stock
  resize rules for lanes, participants, expanded subprocesses, text
  annotations, groups and labels remain untouched.
- **Element links:** A Flow moddle descriptor stores one `<flow:link href="…"/>`
  inside `bpmn:extensionElements`; read/write helpers preserve existing
  documentation and extension values. Host endpoints reuse existing
  `OPEN_EXTERNAL_LINK` and `OPEN_FILE_LINK` message types, routing them to the
  shared open logic with the diagram document as the base for relative paths.
  No new message type or host command path is introduced.
- **State sync:** The toolbar subscribes to selection, command-stack and
  element events and resyncs after in-place external imports; link badges live
  in bpmn-js overlays and are editor-only. Previews remain the existing static
  light `saveSVG()` renders.
- **Theme:** Explicit BPMN DI colors win in light and dark themes; uncolored
  shapes keep Flow theme defaults. Off-screen previews stay light and keep
  custom colors and resized bounds.

## Files and layers

- Webview panel: `src/webview/bpmn-panel/BpmnApp.tsx`,
  `src/webview/bpmn-panel/BpmnToolbar.tsx`,
  `src/webview/bpmn-panel/bpmnEditorControls.ts`,
  `src/webview/bpmn-panel/bpmnResize.ts`,
  `src/webview/bpmn-panel/bpmnLinks.ts`,
  `src/webview/bpmn-panel/bpmn-panel.css`,
  `src/webview/bpmn-panel/bpmn-dark.css`.
- Host routing: `src/editor/handlers/bpmnHandler.ts`, <!-- lint-docs-ignore -->
  `src/editor/diagramCustomEditors.ts`, and the shared
  `src/editor/utils/linkNavigation.ts` helper used by
  `src/editor/handlers/fileHandlers.ts`.
- Tests: Jest fake-modeler and pure helper tests under
  `src/__tests__/webview/panels/` and host tests in
  `src/__tests__/editor/`; Playwright harness page
  `src/__tests__/playwright/harness/bpmn-panel.html` and spec
  `src/__tests__/playwright/bpmn-panel.spec.ts`.
- Acceptance: `specs/188-bpmn-editor-features/acceptance/bpmn-editor-features.md` and its frames
  manifest; fresh screenshots under `specs/188-bpmn-editor-features/acceptance/bpmn-editor-features/`.

## Test layer

Per `harness/docs/TESTING.md § Which layer verifies your change?`: jsdom/Jest
for React toolbar state, command wiring and pure geometry/constraint/link
helpers; Jest host tests for link routing; Playwright real-browser harness for
canvas geometry, drag resize, theme/color rendering, overlays and visual
checks. Acceptance verification records the five frame screenshots, then
`npm run gate` proves the integrated tree.

## Risks and out of scope

- `bpmn-js-task-resize` is old and unmaintained; reimplementing its rule
  behavior avoids stale peer ranges but requires tests for minimum bounds,
  collapsed subprocesses and square event resizing. Event resizing must stay
  square to avoid distorted event circles.
- Equal edge-gap spacing is Flow-owned; it must respect bpmn-js eligibility,
  snap positions consistently and remain a single undo step.
- Flow element links are stored in a BPMN extension element; third-party tools
  may ignore or strip them. An ADR is required for this persisted format before
  implementation.
- External XML imports reset bpmn-js undo history; toolbar state and overlays
  must resync without recreating the modeler.
- Dependency-backed popular extensions (minimap, token simulation, BPMN lint,
  properties panel, create/append anything, embedded comments, element
  templates) are catalogued as Later (ADR) and stay out of Phase 1.
- No auto-align on save, alignment guides, custom hex colors, fixed-gap spacing
  input or resizing data objects/stores.
