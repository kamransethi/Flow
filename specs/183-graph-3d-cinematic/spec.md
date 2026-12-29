# Feature Specification: graph-3d-cinematic

**Mockup**: `specs/183-graph-3d-cinematic/graph-3d-cinematic.html`
**Spec**: `183-graph-3d-cinematic`
**Created**: 2026-12-20
**Status**: Implemented (2026-12-20)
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

The shipped 3D view was a `3d-force-graph` wrapper with library defaults: matte
spheres, thin straight links, an isotropic force blob, a leftover
`scene-nav-info` control hint and an always-running label loop. In a 76-note
review render it read worse than the 2D view: nodes piled into a white blob,
labels overlapped, type glyphs vanished, keyboard navigation and node dragging
were missing, and the camera flattened focused neighbourhoods back into a
plane. At large vault sizes the CPU force layout, per-node meshes and additive
halos saturated, and 3D was not a credible working mode for big vaults.

The approved direction is **cinematic and big-vault first**: a bespoke
`three.js` renderer with real-folder constellations on a tilted 3D ring around
tag hubs, GPU-instanced shaded orbs, additive glow/link shaders, focus flight
with directional link arcs and sparks, demand-driven labels, and no runtime
force simulation in the render path. Folder categories, colours, tags, missing
notes and legend rows all come from the real workspace data and existing graph
category rules — nothing is hardcoded to prototype names.

## Frame requirements

### graph-3d — Cinematic 3D graph

Mockup frame: `graph-3d`

Required elements from the mockup:

- **Cinematic overview from real folders** — Up to eight busiest workspace
  folder categories (exact parent folders, matching the existing Color by Folder
  categories) each form a constellation on a tilted 3D ring; remaining folders
  merge into **Other folders**, and missing notes join the cluster of a linked
  source note. Root-level notes use **Workspace root** when it is among the
  busiest categories. Glowing orbs use the existing category colours, tags are
  real tag nodes arranged as golden central hubs, missing notes are dashed
  coral rings, and inter-cluster links read as delicate coloured filaments.
  Cluster pill labels show the real folder names in overview and hide during
  focus; the existing shell keeps Search graph, counts, Export, Graph settings,
  the bottom toolbar and the colour legend with Tags and Missing note rows.
- **Focus flight and direct open** — Clicking a node (or choosing a search
  result) eases the camera along an arc to the angle that best spreads its
  local neighbourhood. The focused note gains a pulsing selection ring and a
  highlighted label; its neighbours stay lit as shaded glowing orbs while the
  rest of the vault dims to a faint starfield. Outbound arcs glow blue and
  backlinks amber, fade in over a clear gap around the focused core, carry
  travelling sparks and leave brighter ends at the neighbour; `Esc` pulls back
  to the overview. Clicking a resolved note opens it directly in Flow; the
  shared detail panel was removed by the 2026-12-29 spec 221 follow-up (no
  panel DOM), while tags/missing/folder nodes only focus.
- **Tag hub focus and dense-neighbourhood LOD** — Focusing a tag lights its
  linked notes across folders and draws a bounded sampled set of directional
  arcs and sparks from the hub to its notes. When a focus has more than 200
  incident edges or neighbours, arc counts, halo boosts, core sizes, nebula
  opacity and labels scale down so hubs stay legible instead of blowing out to
  white.
- **Labels and hover** — Node labels follow the shared Hover/Zoom/Always label
  modes and collision culling; cluster labels show only in overview, hide when
  the camera is close to a constellation and disappear during focus. Hovering a
  node shows a pointer cursor, subtle ring, hover highlight and a compact
  title/path tooltip that follows the pointer.
- **Big-vault performance** — Node cores use one InstancedMesh with a fresnel
  rim shader, overview links one additive LineSegments, halos, arc ribbons and
  sparks custom GPU point shaders, and the deterministic clustered layout
  settles once per visible graph with no per-frame physics. Sizing follows the
  layout radius so tiny and large vaults stay readable, node/tag/edge/missing
  data all come from the visible graph, and focus arcs are sampled for dense
  focuses instead of drawing every edge.
- **Chrome, keyboard and motion parity** — Header Search graph (`Ctrl F` / `⌘ F`),
  Export PNG and Graph settings with an Auto-orbit toggle; bottom cluster zoom
  out, `3D` readout, zoom in, Fit, Reset, Links/Folders and 2D/3D switches;
  the canvas is focusable with arrow/Home/End hover navigation, Enter/Space
  selection, `F` fit and `0` reset; `Esc` releases focus; shortcuts are ignored
  while typing in inputs; reduced motion shortens flights, disables auto-orbit
  and ring pulse. The canvas stays dark through the `--graph-*` tokens while
  the shell follows the existing shared Flow theme/status bar contract.

**Production mapping and design decisions:** Replaced the `3d-force-graph`
implementation in `src/webview/graph-panel/foam/components/graph-canvas-3d.ts`
with a bespoke `three.js` `GraphCanvas3D` behind the existing element/event
contract used by `foam-graph.ts`. Removed the direct `3d-force-graph` and
`three-spritetext` dependencies and their mocks/tests; kept `three`. Layout,
constellation grouping, focus framing and screen projection live in pure
modules under `src/webview/graph-panel/foam/lib/`; scene-object builders,
shaders, focus arcs/sparks, camera flights and pointer handling are separate
modules, all within the 800-line file budget and with no explicit `any`.
Folder categories reuse exact workspace folder paths (such as docs/guides etc.) and
the same busiest-eight/remaining-Other rule as Color by Folder, so constellation
labels, node colours, tag hubs, missing notes and the existing legend stay
consistent. The Prototype strip and synthetic vault-size buttons are mockup
scaffolding and do not ship. The only new setting is `autoOrbit` in the
webview's `GraphViewSettings` (default true, normalised, persisted through the
existing graph settings save path) exposed as **Auto-orbit in 3D overview** in
the existing Graph settings display section.

## Decisions

- **Renderer split:** `graph-canvas-3d.ts` is a thin Lit shell; pure layout and
  focus framing live in `graph-3d-layout.ts`; shaders and textures in
  `graph-3d-shaders.ts`; scene object builders in `graph-3d-objects.ts`;
  focus arcs/sparks in `graph-3d-focus.ts`; DOM labels/tooltips/export text in
  `graph-3d-labels.ts`; camera/controls/flights/auto-orbit in
  `graph-3d-camera.ts`; pointer picking/hover/Escape in `graph-3d-input.ts`;
  orchestration in `graph-3d-renderer.ts`.
- **Real categories:** `computeConstellations` groups file-like nodes by their
  exact workspace folder path and gives the busiest eight their own colour slot
  matching `assignDirectoryColors`; all remaining folders share **Other
  folders**. Missing notes attach to a linked source note's cluster. Tags are
  excluded from constellations and placed in a compact golden core.
- **Layout and sizing:** Constellations sit on a tilted ring; sub-clusters split
  each constellation into deterministic buckets; positions use a seeded PRNG in
  sorted node-id order so layouts are deterministic. Tag hubs sit at the vault
  core. Marker scale follows the average cluster radius so on-screen orb and
  halo sizes stay consistent from tiny to huge vaults; dense-vault halo
  intensity scales down.
- **Colours and states:** Node colours come from the existing
  `getNodeFillAndBorder` / category rules (active note, groups, Color by,
  missing notes, tags). `graphStates` drives overview/lessened/search-dimming
  and highlighted selections; `highlighted` nodes get the selection ring,
  sized glow boost and styled label, `regular` neighbours stay lit, `lessened`
  nodes become a small-halo starfield, and highlighted links touching the
  focused node become additive arcs/sparks.
- **Focus framing and dense LOD:** `computeFocusView3D` searches bounded
  yaw/elevation candidates around the current view to spread the local
  neighbourhood, and keeps tag focus at the vault centre. Focuses with more
  than 200 incident edges sample up to 90 drawn arcs; crowded non-dense
  neighbourhoods scale halo boost and size by neighbour count. Arcs start
  outside a world-sized gap around the selected core with a quadratic fade.
- **Interaction and motion:** `attachGraphCanvasKeyboard` supplies arrow/Home/
  End hover navigation, Enter/Space select, `F` fit and `0` reset on the
  focusable canvas container. Pointer hover uses projected screen-space picking
  with tooltip and hover ring; click vs orbit is separated by pointer travel/time.
  `Esc` or empty-background click releases focus and fits; `zoomToFit`/`resetView`
  release focus through the existing lock-change contract so the shell clears
  selection. Auto-orbit pauses while the user interacts, never runs while
  focused or under reduced motion, and is toggled by the new setting. Flight
  durations and ring pulse honour reduced motion.
- **Contracts and settings:** No host message or contract payload changes.
  `autoOrbit` is added to `GraphViewSettings` with default/normalisation, wired
  through `foam-graph.ts` and the settings sheet; no new host setting, command
  or status-bar item is introduced.

## Behaviour

| Trigger                             | Result                                                                                                                                                                                                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Open 3D view                        | A short eased dolly frames the tilted-ring constellation overview; disabled or instant under reduced motion; auto-orbit drifts slowly if enabled and not focused.                                                                                            |
| Hover a node                        | Pointer cursor, hover ring, graph hover states and a compact title/path tooltip follow the hovered node; leaving clears them.                                                                                                                                |
| Click a node                        | Selection highlight and centre-on-select drive `centerOnNode`; the camera arcs/orbits to frame the note's neighbourhood; selected ring/label appears, neighbours stay lit, others dim, focused edges become blue outbound / amber backlink arcs with sparks. |
| Choose a search result              | Existing search selects/focuses the node (or tag) and the 3D renderer frames it; tag focus lights linked notes and sampled arcs.                                                                                                                             |
| Press `Esc` (outside inputs)        | Releases focus, clears selection through the lock-change event and fits the overview.                                                                                                                                                                        |
| Click empty background              | Emits background-click so the shell clears selection; when focused, releases focus and fits.                                                                                                                                                                 |
| `F` / `0` with canvas focused       | Fits the graph / resets the view; ignored while typing in search or settings fields.                                                                                                                                                                         |
| Arrow keys, Home, End, Enter/Space  | Move hover focus across projected nodes, select the focused node, or wrap through id order.                                                                                                                                                                  |
| Toolbar zoom in/out, Fit, Reset     | Animate camera distance around the current target; Fit/Reset release focus and fit preserving or restoring the canonical view direction; 2D canvas behaviour is unchanged.                                                                                   |
| Toggle Auto-orbit in Graph settings | Persists `autoOrbit`; stops or resumes the slow overview orbit without affecting focus views.                                                                                                                                                                |
| Toggle links/folders or 2D/3D       | Existing shell switches; switching back to 2D restores the existing 2D canvas.                                                                                                                                                                               |
| Export as PNG                       | Composites the rendered WebGL scene over the graph background plus current labels/cluster pills.                                                                                                                                                             |
| Resize viewport                     | Renderer, camera aspect, point scales and label projections update without reloading.                                                                                                                                                                        |

## Design

- Always-dark canvas through `--graph-*` tokens; the existing Flow shell
  (header, search, toolbar, legend, theme/status bar, no detail panel after the
  2026-12-29 spec 221 follow-up) stays on the shared current contract rather
  than introducing new chrome.
- DOM labels/tooltips are styled inside the component's shadow root with
  grammar/palette variables; pills use the muted label colour, selected labels
  use the active label colour and background, and missing labels are italic.
- No new icons, commands, host settings or visual baselines beyond the graph
  acceptance screenshot; no new shared component is introduced.

## Out of scope

- The 2D canvas, Folders structure layout beyond mapping existing folder data,
  and the semantic graph capabilities from later roadmap phases.
- Shipping the prototype's synthetic vault generator, vault-size buttons, FPS
  readout or dev strip.
- A 3D-native tag detail card beyond the existing selection/lock behaviour
  (the shared note detail panel was removed 2026-12-29); tag nodes are still
  searchable/focusable.
- Theme-following exception for the dark graph canvas or changes to the
  existing shared status bar/theme surface contract.

## Testing

- Jest: `src/__tests__/webview/graph/graph3dLayout.test.ts` covers real-folder
  constellations, busiest-eight + Other folders merging, missing-note placement,
  tag/missing edge markers, deterministic layout, focus framing, and the
  Auto-orbit default/normalisation. Existing graph settings/UX/panel tests pass.
- Playwright: `src/__tests__/playwright/graph-webview.spec.ts` includes the
  cinematic 3D suite using the realistic vault fixture (`?fixture=vault`) to
  verify real-folder cluster labels vs legend, hover tooltip, keyboard focus
  with no detail panel and Escape release, search note/tag focus and the
  Auto-orbit setting, plus the existing 3D toggle/node-click coverage.
- Acceptance: fresh rendered production-harness screenshot under
  `specs/183-graph-3d-cinematic/acceptance/graph-3d-cinematic/`, checklist verified with
  `npm run acceptance:verify -- specs/183-graph-3d-cinematic/acceptance/graph-3d-cinematic.md`.
- Gate: build, lint, Jest, Playwright and E2E levels via `npm run gate`.

## Files

| File                                                                                                                                                         | Role                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| `src/webview/graph-panel/foam/components/graph-canvas-3d.ts`                                                                                                 | New Lit shell around the bespoke renderer, events, labels and keyboard access.                   |
| `src/webview/graph-panel/foam/lib/graph-3d-layout.ts`                                                                                                        | Pure constellation grouping, deterministic layout, sizing, focus framing and projection helpers. |
| `src/webview/graph-panel/foam/lib/graph-3d-shaders.ts`                                                                                                       | GLSL core/halo/spark shaders, material factories and canvas textures.                            |
| `src/webview/graph-panel/foam/lib/graph-3d-objects.ts`                                                                                                       | Instanced cores, additive halos/links, nebula haze and parallax starfield builders.              |
| `src/webview/graph-panel/foam/lib/graph-3d-focus.ts`                                                                                                         | Directional focus arcs, glow ribbons and travelling sparks with dense sampling.                  |
| `src/webview/graph-panel/foam/lib/graph-3d-labels.ts`                                                                                                        | Cluster/node label DOM, shared label-mode picking, hover tooltip and PNG label drawing.          |
| `src/webview/graph-panel/foam/lib/graph-3d-camera.ts`                                                                                                        | Orbit controls, focus flights, intro, zoom/fit/reset, auto-orbit and reduced motion.             |
| `src/webview/graph-panel/foam/lib/graph-3d-input.ts`                                                                                                         | Screen-space picking, hover, click vs orbit, key Escape handling.                                |
| `src/webview/graph-panel/foam/lib/graph-3d-renderer.ts`                                                                                                      | Renderer orchestration, state application, links/nebulas, labels/rings and export.               |
| `src/webview/graph-panel/foam/foam-graph.ts`                                                                                                                 | Passes the Auto-orbit setting to the 3D canvas.                                                  |
| `src/webview/graph-panel/graphSettings.ts`, `src/webview/graph-panel/graphSettingsSheet.ts`, `src/shared/payloads/graphPayloads.ts`                          | Auto-orbit default, normalisation, settings type and Display checkbox.                           |
| `src/__tests__/webview/graph/graph3dLayout.test.ts`, `src/__tests__/playwright/graph-webview.spec.ts`, `src/__tests__/playwright/harness/graph-harness.html` | Layout/settings unit coverage, 3D browser tests and realistic vault fixture.                     |
| `package.json`, `package-lock.json`, `harness/checks/baselines/architecture-baseline.json`                                                                   | Removed wrapper dependencies/mocks and stale baseline entries.                                   |
| `docs/site/05.knowledge/01.knowledge-and-views.md`                                                                                                               | Updated 3D view documentation.                                                                   |
