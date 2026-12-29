# Feature Specification: graph-2d-renderer

**Mockup**: `(not retained)`
**Spec**: `184-graph-2d-renderer`
**Created**: 2026-12-20
**Status**: Superseded — replaced by specs/221-graph-2d-return/spec.md (Canvas2D Constellation Bloom engine)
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

The 2D view renders through the `force-graph` canvas wrapper with `Painter`:
a CPU canvas redraw for every node and link, small matte dots, no hover
tooltip, no focus arc direction or sparks, and canvas-based label logic that
does not share the cinematic 3D renderer's clarity or big-vault GPU path. The
approved direction is a bespoke three.js orthographic WebGL renderer using the
already-bundled `three` dependency while keeping the existing `d3-force` layout,
Folders rings, drag, Advanced layout-force settings and shell contract.

## Frame requirements

### graph-2d — GPU 2D graph

Mockup frame: `graph-2d`

Required elements from the mockup:

- **GPU 2D renderer**: Replace the `force-graph` wrapper with a bespoke
  three.js orthographic WebGL renderer: instanced node discs and rings, additive
  halo points, instanced base links, curved highlighted focus arcs and travelling
  spark points. Keep node sizing by degree, existing category colours, missing
  coral dashed rings/links, Labels modes, export PNG and the existing shell.
- **Focus, arcs and detail card**: Selecting a node opens the shared detail card
  and eases the camera to frame it with a smooth flight; highlighted outbound
  links glow blue and backlinks amber, curved away from the core with a gap and
  travelling sparks; neighbours stay lit while the rest dims. `Esc` fits the view
  and background click clears selection through the existing shell events.
- **Hover, tooltip and navigation**: Hover shows a pointer cursor, hover ring,
  highlight state and a compact title/path tooltip; pointer drag moves nodes,
  background drag pans, wheel zooms around the cursor, and the canvas keeps
  keyboard arrow/Home/End hover navigation, Enter/Space selection, `F` fit and
  `0` reset with focusable `#canvas-container`.
- **Motion and flow settings**: Link animation Off/Forward/Reverse controls
  spark flow direction; reduced motion makes camera flights instant and disables
  sparks; focus arcs cap and scale widths/alphas for dense tag/neighbourhood
  focuses; force layout settings still map to d3-force spacing/repel/link/damping.
- **Big-vault performance and layout**: GPU instancing draws large node/link
  sets; labels are culled offscreen and by collision through the shared
  `selectLabels` strategy; frames render on demand (simulation ticks, camera
  flights, sparks, pointer/state changes) with no idle redraw; initial positions
  are seeded deterministically by real folder names and Links/Folders views keep
  their layout and legend.
- **Always-dark shell chrome**: The Knowledge Graph panel, header, bottom
  toolbar, legend, settings sheet, detail card, issues tray, search results and
  shared status bar stay in the fixed Flow-dark KG theme regardless of the Flow
  theme setting; the shared status bar omits theme picker/mode controls on the
  graph surface only.

Production mapping and design decisions: The Lit shell in
`foam/components/graph-canvas.ts` mounts `Graph2DRenderer` split into shader,
scene, camera, labels, focus and simulation modules under `foam/lib/`. Existing
`foam-graph.ts` prop/event/method contracts are preserved; no host message,
contract payload, setting or command is added. `force-graph` is removed from
dependencies.

## Decisions

- **Renderer split:** `graph-canvas.ts` keeps the exported viewport/fit helpers
  and Lit element plumbing; `graph-2d-shaders.ts` owns GLSL and materials; <!-- lint-docs-ignore -->
  `graph-2d-scene.ts` owns instanced geometry and attribute buffers; <!-- lint-docs-ignore -->
  `graph-2d-camera.ts` owns fit/zoom/flight/projection; `graph-2d-labels.ts`
  owns canvas label layout (`selectLabels`), badges, tooltip and PNG label
  drawing; `graph-2d-focus.ts` owns focused arc/spark descriptors;
  `graph-2d-simulation.ts` owns deterministic folder seeding and d3-force
  setup/warm-up; `graph-2d-renderer.ts` orchestrates state, input and render.
- **Colours and states:** Node paint, focus ring, label colour, link colour,
  highlighted backlink colour and missing shapes come from the existing
  `colors.ts` / palette helpers and `graphStates`, so 2D, 3D, legend and detail
  visuals agree. Dark canvas tokens come from `--graph-*`.
- **Camera and motion:** Camera uses graph-space pan/zoom with eased cubic
  flights; fit derives bounds with padding and respects `maxFitZoom`; the
  first load starts at 1.5x the fit zoom and flies to fit over 500 ms with a
  halo pulse while moving; reduced motion makes flights instant and disables
  the pulse; zoom readout and `canvas-zoom` events preserve the whole-percent
  contract.
- **Theme fixed on graph:** `graphWebview.ts` calls
  `initFlowTheme("dark", { lockToDark: true })`, the host renders dark/flow
  attributes and `createPanelShell` uses `showThemeControls: false`; other
  surfaces still follow Flow themes normally.
- **Removed legacy dependency:** `force-graph` leaves `package.json` and the
  lockfile; `d3-force` remains for layout/forces and `three` is reused from 3D.

## Behaviour

| Trigger | Result |
| --- | --- |
| Open 2D view | Existing layout seeds deterministically and warms d3-force; the camera opens 1.5x zoomed in and eases out to fit the graph with padding over 500 ms while a gentle halo pulse plays, then comes to rest with no idle redraw; reduced motion snaps straight to fit. |
| Hover a node | Pointer cursor, hover state ring, focused label and compact title/path tooltip follow the pointer; leaving clears hover/tooltip. |
| Click a node | Existing `canvas-node-click` selection event drives states and detail card; `centerOnNode` eases to the selected note and zoom. |
| Click background / Shift-click | Existing background/node click contract preserves append-selection behavior and clears selection through shell. |
| Drag a node / drag background / wheel | Node moves and reheats force layout; background pans; wheel zooms around pointer; readout updates. |
| Choose search/focus result | Existing focus selects node and `centerOnNode` frames it; highlighted links become curved blue outbound / amber backlink arcs with sparks unless flow off or reduced motion. |
| `F` / `0` with canvas focused | Fit / reset view; ignored while typing in inputs. |
| Arrow keys, Home, End, Enter/Space | Move hover/focus across nodes, select focused node, wrap by id order; focusable `#canvas-container` parity remains. |
| Toolbar zoom, Fit, Reset, 2D/3D, Links/Folders | Existing shell/toolbar calls zoom/flight/fit/reset and view toggles; Folders view keeps its radial layout and legend. |
| Toggle labels/forces/link flow/node size etc. | Existing settings update label modes/sizes, force layout simulation, spark direction/off and node sizing. |
| Export as PNG | Composites WebGL scene over graph background with current labels/badges to a PNG data URL. |
| Resize viewport | Renderer, canvas, camera frustum, label overlay and hit testing update without reload. |
| Flow theme update | Graph webview ignores it and stays fixed dark; shared status bar theme controls are omitted on graph only. |

## Design

- Canvas uses `--graph-*` tokens through existing palette/default colors; no hex
  literals are introduced under `graph-panel/`.
- Shared Flow status bar and PanelShell chrome render in fixed Flow dark on the
  graph surface, with theme picker/mode controls hidden via the new
  `showThemeControls` option.
- No new shared components, icons, commands, host settings or contract payloads;
  existing graph settings sheet and detail card are reused.

## Out of scope

- The 3D renderer and Inspector local graph canvas (`Painter`).
- A new layout engine or removal/re-meaning of Advanced layout-force settings.
- Shipping the prototype's synthetic vault size buttons, FPS readout, prototype
  strip or mockup sample data.
- Theme control changes outside the graph panel; other surfaces keep their
  existing theme picker and mode toggle.

## Testing

- Jest: update graph host/webview theme-lock and omitted-status-control tests;
  add pure 2D camera/focus/simulation tests; keep label-selection shared
  strategy test covering the new 2D labels module; existing graph tests pass.
- Playwright: update 2D graph webview/polish/visual specs for WebGL pixel
  checks, hover tooltip, focus arcs/sparks, reduced motion, keyboard and export;
  add realistic vault 2D interaction coverage; refresh graph visual baselines.
- Acceptance: fresh rendered production-harness screenshot under
  `specs/184-graph-2d-renderer/acceptance/graph-2d-renderer/`, checklist verified with
  `npm run acceptance:verify -- specs/184-graph-2d-renderer/acceptance/graph-2d-renderer.md`.
- Gate: build, lint, Jest, Playwright smoke, E2E smoke and visual via
  `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `src/webview/graph-panel/foam/components/graph-canvas.ts` | Thin Lit shell around the new GPU 2D renderer, props, events, keyboard and export. |
| `src/webview/graph-panel/foam/lib/graph-2d-shaders.ts` | GLSL shaders and material factories for nodes, halos, links, arcs and sparks. <!-- lint-docs-ignore --> |
| `src/webview/graph-panel/foam/lib/graph-2d-scene.ts` | Instanced geometry/builders, buffers and scene attribute updates. <!-- lint-docs-ignore --> |
| `src/webview/graph-panel/foam/lib/graph-2d-camera.ts` | Camera state, fit/zoom/flight/projection and screen/world conversion. |
| `src/webview/graph-panel/foam/lib/graph-2d-labels.ts` | Shared-selectLabels overlay, badges, tooltip and export label drawing. |
| `src/webview/graph-panel/foam/lib/graph-2d-focus.ts` | Focus arc/spark descriptors, curve sampling and dense-focus scaling. |
| `src/webview/graph-panel/foam/lib/graph-2d-simulation.ts` | Deterministic folder seeding and d3-force simulation setup/warm-up. |
| `src/webview/graph-panel/foam/lib/graph-2d-renderer.ts` | Renderer orchestration, input, state application, render loop and export. |
| `src/webview/graph-panel/foam/foam-graph.ts` | Existing 2D prop/event contract (no host contract change). |
| `src/webview/graph-panel/graphWebview.ts`, `src/webview/shared/flowTheme.ts`, `src/webview/shared/flowStatusbar.ts`, `src/webview/core/uiDomPanels.ts`, `src/features/flow/graphPanel.ts`, `src/services/flowThemeBroadcaster.ts` | Fixed-dark KG theme lock, hidden graph theme controls, host HTML dark attrs and comments. |
| `src/webview/graph-panel/graph.components.css`, `src/webview/shared/themes/graph.css` | Updated always-dark KG chrome comments. |
| `src/__tests__/webview/graph/graph2d*.test.ts`, `src/__tests__/webview/graph/labelSelection.test.ts`, `src/__tests__/webview/panels/graphPanelDark.test.ts`, `src/__tests__/features/flow/graphPanelHost.test.ts`, `src/__tests__/webview/shared/flowTheme.test.ts`, `src/__tests__/playwright/graph-webview.spec.ts`, `src/__tests__/playwright/graph-polish.spec.ts` | Unit/browser coverage for renderer, theme lock and shell parity. |
| `src/__tests__/playwright/graph-*.visual.spec.ts`, `src/__tests__/playwright/*-snapshots/*` | Refreshened graph 2D visual baselines. |
| `docs/site/05.knowledge/01.knowledge-and-views.md`, `specs/184-graph-2d-renderer/spec.md`, `specs/184-graph-2d-renderer/acceptance/graph-2d-renderer.*` | Updated user docs, implemented spec and verified acceptance evidence. |
| `package.json`, `package-lock.json`, `jest.config.js`, `harness/docs/TESTING.md`, `harness/checks/baselines/architecture-baseline.json` | Removed `force-graph` dependency/references and stale baseline entries. |
