# Frame acceptance — graph-2d-renderer

Spec: specs/184-graph-2d-renderer/spec.md
Mockup: (not retained)
Manifest: specs/184-graph-2d-renderer/acceptance/graph-2d-renderer.frames.json
Created: 2026-12-20

| Frame / menu | Owning production surface | Concrete change | Test / check | Fresh screenshot | Status |
| --- | --- | --- | --- | --- | --- |
| graph-2d — GPU 2D graph | `src/webview/graph-panel/foam/components/graph-canvas.ts`, `src/webview/graph-panel/foam/lib/graph-2d-renderer.ts`, `src/webview/graph-panel/foam/lib/graph-2d-scene.ts`, `src/webview/graph-panel/foam/lib/graph-2d-shaders.ts`, `src/webview/graph-panel/foam/lib/graph-2d-camera.ts`, `src/webview/graph-panel/foam/lib/graph-2d-labels.ts`, `src/webview/graph-panel/foam/lib/graph-2d-focus.ts`, `src/webview/graph-panel/foam/lib/graph-2d-simulation.ts`, `src/webview/graph-panel/foam/lib/graph-2d-data.ts`, `src/webview/graph-panel/graphWebview.ts`, `src/webview/shared/flowTheme.ts`, `src/webview/shared/flowStatusbar.ts`, `src/webview/core/uiDomPanels.ts`, `src/features/flow/graphPanel.ts` | Replace the `force-graph` wrapper with a bespoke three.js orthographic WebGL renderer: instanced nodes/halos/links, curved blue-outbound/amber-backlink focus arcs and sparks, shared label-mode collision culling with a canvas overlay, hover tooltip, pan/zoom/node-drag, focus/fit flights, keyboard parity, PNG export, deterministic folder seeding with d3-force layout and demand-driven frames. Lock the Knowledge Graph panel, toolbar, pills, legend and shared status bar to the fixed Flow-dark KG theme and omit graph theme controls. | `npx playwright test src/__tests__/playwright/graph-webview.spec.ts` | `specs/184-graph-2d-renderer/acceptance/graph-2d-renderer/overview.png` | complete | <!-- lint-docs-ignore -->

## Required items

### graph-2d — GPU 2D graph

- [x] **1. GPU 2D renderer** — Replace the `force-graph` wrapper with a bespoke three.js orthographic WebGL renderer: instanced node discs/rings, additive halo points, instanced links, curved focus arcs and sparks. Keep node sizing by degree, existing category colours, missing coral dashed rings/links, Labels modes, export PNG and the existing shell.
- [x] **2. Focus, arcs and detail card** — Selecting a node opens the shared detail card and eases the camera to frame it; highlighted outbound links glow blue and backlinks amber, curved away from the core with a gap and travelling sparks; neighbours stay lit while the rest dims. `Esc` fits and background click clears selection through existing shell events.
- [x] **3. Hover, tooltip and navigation** — Hover shows pointer cursor, hover ring, highlight state and a compact title/path tooltip; pointer drag moves nodes, background drag pans, wheel zooms around the cursor, and the focusable canvas keeps arrow/Home/End hover navigation, Enter/Space selection, `F` fit and `0` reset.
- [x] **4. Motion, flow and layout settings** — Link animation Off/Forward/Reverse controls spark flow; reduced motion makes camera flights instant and disables sparks; dense focuses cap/scale arcs; force layout settings still map to d3-force spacing/repel/link/damping and Links/Folders layouts remain.
- [x] **5. Big-vault performance and labels** — GPU instancing handles large node/link sets; labels use shared `selectLabels` collision culling with offscreen culling through the overlay; frames render on demand without idle redraw; initial positions seed deterministically from real folder names.
- [x] **6. Always-dark KG shell chrome** — Fixed Flow-dark KG theme on the graph panel, header, bottom toolbar, legend, settings sheet, detail card, issues tray, search results and shared status bar regardless of the Flow theme setting; the graph status bar omits the theme picker and mode toggle while other surfaces keep them.
