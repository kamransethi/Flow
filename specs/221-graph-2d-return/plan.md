# Implementation Plan: graph-2d-return

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-28
**Status**: Approved by Kamran 2026-12-28 22:15 EST (G1–G4); owner hand-test follow-up 2026-12-29 11:37 EST supersedes the detail-card part of G3/G4 (remove the detail panel; clicking a document/note opens it directly). Implementation lane: APPSERV (NAS), OpenCode Go DeepSeek. Stop before merge/push/publish.
**Owner decision**: Variant A — Constellation Bloom (pure A), `d3-force` 3.0.0 used directly, no `force-graph` wrapper.
**Reference prototype**: `specs/221-graph-2d-return/flow-repo-samples/prototype-a-flow-repo-d3-force.html`.

## Approval gates

- **G1 — Scope**: production 2D Knowledge Graph only; Folders and 3D keep their shipped behaviour, and B/C prototypes are not built. No publish/release.
- **G2 — Lazy engine seam**: move the new 2D renderer into a versioned lazy `graph-engine` bundle loaded by the graph webview through the host-injected URI, so `graph.js` (shell, Folders/3D and chrome) stays lean.
- **G3 — Controls mapping**: keep the existing Link animation setting as the Link spark flow control (on/off/direction), add a persisted `Reduced motion` toggle that ORs with the OS preference, and add one `Refresh` toolbar action. Routing/labels follow the existing production shell rather than cloning the prototype's dev strip.
- **G4 — Folders/3D**: Folders mode keeps its depth-ring layout and shipped controls through the new 2D engine; the 3D renderer and its files are not changed. The prototype's Folders/3D toasts are not shipped because those views are real in Flow.

No open product questions; plan approval accepts these defaults or requests changes before any code is written.

## Fact-check against the current tree

- `d3-force` 3.0.0 is already a devDependency in `package.json` and in `package-lock.json`; `src/webview/graph-panel/foam/lib/graph-2d-simulation.ts` already imports it. No new dependency or lockfile change is needed, and `force-graph` stays absent.
- The 2D path was a bespoke Three.js WebGL renderer (`graph-2d-renderer.ts`, `graph-2d-scene.ts`, `graph-2d-shaders.ts`); `graph-canvas.ts` mounts it and emits the events consumed by `foam-graph.ts`. The 3D path is separate and shares Three.js. <!-- lint-docs-ignore -->
- The production shell already has search with arrow-key navigation, toolbar zoom/Fit/Reset, settings sheet, detail card, PNG export, Folders/2D/3D switches and a 3D focus chip (the detail card is removed by the 2026-12-29 owner follow-up; document clicks open the note directly). The 2D hover tooltip and focus states exist but do not yet have the Foam-style hover neighbourhood, curved arcs with travelling particles, Bloom entrance, halo or spring drag.
- The prototype draws all nodes/links/labels on one Canvas2D canvas, uses hard-coded colours, has a prototype-only dev strip and a custom collide force that is O(N²). Production must map colours to `--graph-*` tokens/palette helpers, reuse the shell, and use `d3-force`'s `forceCollide` (quadtree) for large vaults.
- Baseline release measurement on this branch (2026-12-28): `dist/graph.js` = **975,774 B** (budget 1,069,056 B, headroom 93,282 B); `dist/graph.css` = **213,026 B** (unchanged planned).

## Approach

Implement in six independently testable slices after plan approval:

1. **Lazy engine seam and contract**: add a new webview build entry for the 2D engine (IIFE exposing a global factory), pass a versioned URI via `webviewHtml` init (same pattern as the Mermaid/modeler loaders), and inject it with the page CSP nonce on first 2D/Folders mount. Keep `foam-graph.ts` props/events and `graph-canvas.ts` public methods as the contract; the canvas shell queues props until the engine is ready, and `graph-2d-renderer.ts` becomes the adapter preserving its existing option/method surface. On load failure show the existing graph status error state with retry. The 3D renderer and `graph-canvas-3d.ts` stay untouched.
2. **Canvas2D engine + Constellation Bloom overview**: replace the 2D Three.js scene/shaders with a d3-force + Canvas2D engine adapted from the prototype (camera pan/zoom, edges, nodes, particles, hover/click/drag, export, dispose). Build the Bloom layout from production data: folder hubs on a ring ordered by node count, notes clustered around their folder hub, tags at the central golden hub, missing notes in their source folder. Folder colours come from the same `assignDirectoryColors` / palette path as the legend; tag/backlink/missing/label colours come from `readGraphPalette(getCSSVar)` and existing `colors.ts`. Re-read tokens on `refreshTheme`. Reuse deterministic seeding and scale warmup ticks by node count. In Folders structure mode keep the existing depth force/ring layout and do not run constellation bloom.
3. **Entrance, camera and motion**: Bloom starts collapsed on folder hubs (tags near the origin) with the camera busiest-folder focused (`k` ~2.55); halo rings expand while nodes bloom cluster-by-cluster with ease-out stagger as the camera eases to fit, then labels/links fade in. Add `Refresh` to the toolbar (2D only). Replay uses current home targets and restarts from the collapsed pose. Reduced motion (OS preference or new setting) snaps entrance/camera, disables particles and settles drag immediately; real gestures cancel camera tweens. Keep canvas/label/fit tracking via `ResizeObserver`.
4. **Hover, selection, focus and controls**: keep the existing `foam-graph` GraphStates pipeline as the state source, but give the canvas renderer the Foam focus model: hover and selection union into a focus set; origins and direct neighbours stay lit, unrelated nodes dim; incident links highlight blue outbound / amber backlink with curved arcs and travelling particles, tooltip follows the pointer and leaving clears hover. Owner follow-up 2026-12-29: selection of a resolved document/note opens it directly (`graph.openNote`) with no detail panel; tags, missing notes and folder hubs only focus (focus chip, arcs, symmetric camera framing — no card padding). Background click, Esc, Reset and F clear focus and ease to fit; Ctrl/Cmd+F keeps the existing search keyboard navigation. Keep zoom/Fit/Reset/Export PNG and Flow theme refresh; do not add prototype Folders/3D toasts.
5. **Alive spring drag**: add a live spring layer over the settled Bloom home positions (`_tx`/`_ty`): dragged node follows the pointer on home + link springs, linked neighbours follow and spring back, dropped node keeps its new home, neighbours settle, and the fit bounds update on release. Drag never changes focus, cancels the entrance/camera tween, and stops when settled; Replay restarts from the current homes. Existing Folders depth layout keeps its own behaviour.
6. **Large-vault strategy and verification**: constant screen-space node radii and label font sizes; label priority **hover > selected > focus neighbours > tags > degree**; cached text measurement, collision boxes resolved through a spatial hash grid, off-screen culling, a non-focused label cap (64), prebuilt adjacency/link indexes, no O(N²) collide or label scans, and demand-driven `requestAnimationFrame` that idles when settled. Benchmark and test a neutral synthetic vault (1k+ nodes) for frame time, label count and settling. Then Playwright/visual/E2E tests, screenshots and peer review, acceptance verification and the full gate.

## Architecture and contracts

- **Runtime**: webview-only DOM/canvas work; no new host messages, storage keys or commands. The only shared type change is the additive `display.reducedMotion` boolean in `GraphViewSettings` (`src/shared/payloads/graphPayloads.ts`), normalized in `graphSettings.ts`; `linkFlow` remains the Link spark flow/on-off/direction setting.
- **Engine loader**: `graphPanel.ts` passes the versioned engine URI to `webviewHtml` init; the graph webview reads it once, injects one nonce script on demand and caches the load promise. Only the 2D/Folders canvas requests it; the panel shell, settings and 3D view render without it. `graph-canvas.ts` shows a loading state until the engine factory resolves; failures surface through the graph panel error state and do not throw unhandled rejections.
- **Renderer contract**: `graph-2d-renderer.ts` keeps its existing `setVisibleGraph` / `setStates` / `setStyle` / `setForces` / `setLabelOptions` / `setNodeSizeMultiplier` / `setLinkWidthMultiplier` / `setAnimateLinks` / `setMaxFitZoom` / `setHoverNode` / `setKeyboardFocus` / `centerOnNode` / `zoomToFit` / `resetView` / `zoom` / `zoomBy` / `zoomPercent` / `exportImage` / `sparkCount` / `arcCount` / `dispose` surface (plus a replay trigger on the canvas/foam-graph path) so `foam-graph.ts` and `graphWebview.ts` keep their prop/event contract. Canvas events (`canvas-node-hover`, `canvas-node-click`, `canvas-background-click`, `canvas-zoom`) stay the same.
- **Palette and theme**: every canvas colour is read from `--graph-*` / Flow tokens through `readGraphPalette(getCSSVar)` and existing `palette.ts` / `colors.ts`; no prototype hex literals. The same `ResolvedStyle.directoryColors` feeds nodes and the legend. Missing notes keep dashed coral rings, tags keep gold fill, outbound/backlink use the existing link-active/backlink tokens. Theme preset changes call `refreshTheme` and repaint without a reload.
- **Build and budgets**: add the lazy entry to `scripts/build-webview.js`, a presence/symbol check in `scripts/verify-build.js`, a budget in `scripts/lib/bundleBudgets.js`, and a knip entry. Classify the lazy chunk in `src/__tests__/architecture/webviewSurfaceChrome.test.ts` as excluded (it is an engine chunk, not a chrome surface; the `graph` shell stays covered). Record the bundle-by-bundle measurements and update budgets in the same change.
- **Folders and 3D**: `src/webview/graph-panel/foam/lib/folder-graph.ts` and the depth force stay; Folders mode uses the new canvas engine with its depth layout and existing controls. `graph-3d-*.ts` and `graph-canvas-3d.ts` are untouched. The renderer must choose the depth layout when visible data carries `depth` nodes.
- **Large vault**: use d3-force's quadtree `forceCollide`, not the prototype's pairwise collide loop; draw only links/nodes intersecting the viewport plus margin; labels use the priority above, cached text widths, collision boxes resolved with a spatial grid, a 64-label non-focus cap and constant font size; precompute link endpoint objects and adjacency maps on data changes; run the spring layer only while dragging/settling and stop RAF when nothing animates. Warmup ticks scale with node count as today.

## Files and layers

<!-- lint-docs-ignore-start -->

| Area | Files / existing patterns | Test layer |
| --- | --- | --- |
| Engine (new lazy chunk) | new `src/webview/graph-panel/foam/lib/graph-2d-canvas-engine.ts`, `graph-2d-bloom.ts`, `graph-2d-live-drag.ts`, `graph-2d-canvas-labels.ts`; new entry `src/webview/graph-panel/graph-engine.ts`; rewrite `graph-2d-renderer.ts` as adapter; rework `graph-2d-camera.ts`, `graph-2d-data.ts`, `graph-2d-focus.ts`, `graph-2d-simulation.ts`, `graph-2d-labels.ts`; delete Three-only `graph-2d-scene.ts` and `graph-2d-shaders.ts` | Jest pure engine tests + Playwright canvas interaction/visual |
| Graph shell and panel | `src/webview/graph-panel/foam/components/graph-canvas.ts` (loader, single 2D canvas, tooltip, keyboard), `src/webview/graph-panel/foam/foam-graph.ts` (same props/events, replay method), `src/webview/graph-panel/graphWebview.ts`, `graphToolbar.ts`, `graphSettings.ts`, `graphSettingsSheet.ts`, `src/shared/payloads/graphPayloads.ts` | Jest graph panel/settings tests + Playwright harness + E2E `17-knowledge-graph.spec.ts` |
| Host and build | `src/features/flow/graphPanel.ts` (engine URI init in `webviewHtml`), `scripts/build-webview.js`, `scripts/lib/bundleBudgets.js`, `scripts/verify-build.js`, `knip.json`, `src/__tests__/architecture/webviewSurfaceChrome.test.ts` (excluded lazy chunk), `src/__tests__/playwright/harness/graph-harness.html` | Jest host/build/budget tests + release build check |
| Tests | update `src/__tests__/webview/graph/graph2dRenderer.test.ts`, `graphSettings.test.ts`, `labelSelection.test.ts`, panel tests; new `src/__tests__/webview/graph/graph2dBloom.test.ts`, `graph2dLiveDrag.test.ts`; new Playwright `src/__tests__/playwright/graph-bloom.spec.ts`; update `graph-webview.spec.ts`, `graph-polish.spec.ts`, `graph-folder-view.visual.spec.ts`, `graph-missing-note.visual.spec.ts`; update E2E knowledge-graph spec | Jest + Playwright + visual + E2E + gate |
| Acceptance and records | update `specs/221-graph-2d-return/spec.md` decision/out-of-scope/status, fill `acceptance/graph-2d-return.md` row A and required items, screenshots under `specs/221-graph-2d-return/acceptance/graph-2d-return/`; new ADR via `npm run adr:new` (direct d3-force canvas renderer + lazy engine); regenerate ADR catalog; `CHANGELOG.md` entry | `npm run acceptance:verify -- specs/221-graph-2d-return/acceptance/graph-2d-return.md`, `npm run gate` |

<!-- lint-docs-ignore-end -->

## Bundle-size delta

- **Measured baseline (2026-12-28, release build on this branch)**: `dist/graph.js` 975,774 B; budget 1,069,056 B (93,282 B headroom); `dist/graph.css` 213,026 B.
- **Final measured split (2026-12-28 release build after review fixes)**: `graph.js` **915,192 B** (−60,582 B versus baseline; budget 1,007,616 B), lazy `graph-engine.js` **81,473 B** (budget 90,112 B), `graph.css` **211,804 B** (budget 233,472 B). `graph.js` lost the 2D Three.js scene/shader/renderer modules and d3-force; Three.js itself stays because 3D ships unchanged.
- **Net when the 2D canvas opens**: about +20 KB total versus the old single bundle (915,192 + 81,473 = 996,665 B), paid on demand; a 3D-only/shell open is about 61 KB lighter. No `force-graph` bundle; `package.json` and `package-lock.json` unchanged (d3-force already present).

## Test and acceptance plan

- **Jest (pure + host)**: bloom layout/hub ordering/entrance plan/determinism, palette/legend agreement and token resolution, label priority/collision boxes/constant screen space, spring drag homes/return/fit, settings normalization (`reducedMotion`, `linkFlow`), loader cache/nonce behavior, host HTML init URI, bundle budget/verify-build presence, and shell/FoamGraph contract regressions.
- **Playwright (browser harness)**: Bloom entrance (collapsed busiest-folder start, bloom + camera fit, halo, labels/links fade), Refresh, reduced motion snapping/no particles, hover focus + blue/amber arcs + particles + pointer-following tooltip + leave clear, click/search focus card + chip + neighbourhood framing + background/Esc/Reset/F clear, spring drag neighbours-home-fit, zoom/Fit/Reset/Export PNG, settings toggles, Folders depth view and 3D unchanged, theme refresh, lazy engine request timing/error, and a 1k-node neutral fixture for label cap/frame/culling. Update affected visual baselines; keep sample fixtures neutral (no billing or workplace-specific examples).
- **E2E**: update `17-knowledge-graph.spec.ts` to prove the panel loads the lazy engine under real webview CSP and that panel interactions still work.
- **Acceptance**: capture fresh screenshots under `specs/221-graph-2d-return/acceptance/graph-2d-return/` for the `2d-variant-a — Constellation Bloom` row, name the concrete production surface, check every required item for that row, update the linked spec out of Draft, then run `npm run acceptance:verify -- specs/221-graph-2d-return/acceptance/graph-2d-return.md`. Rows B/C stay prototype-only and are not marked complete. <!-- lint-docs-ignore -->
- **Review and gate**: run focused tests, mandatory `flow-review` (touches shared payload type/build scripts/trust-boundary asset loading), then `npm run gate` (includes `test:visual` for webview changes). Measure release bundle sizes and update budgets in the same change.

## Risks and residuals

- **Canvas2D vs WebGL feel**: Canvas2D may differ in crispness/perf on very large vaults or high-DPR displays; mitigated by constant screen-space drawing, demand-driven frames, spatial label collision, quadtree collide and a 1k-node benchmark. Very large (multi-thousand node) low-end hardware performance remains a residual to measure.
- **Lazy load failure/CSP**: a missing/non-versioned URI or CSP regression would leave the 2D canvas blank; loader error state, versioned asset URI, Playwright lazy-load test and real-VS Code E2E cover it. First 2D open adds one script request.
- **Behaviour and visual churn**: hover/selection focus, curves/particles and entrance alter existing graph snapshots and tests; update them deliberately with regression coverage for search, direct-open/click routing, keyboard nav, chart export and Folders/3D. Deleting the detail card and Three-only 2D modules must not leave dead-code/import lint failures.
- **State edges**: data/filter updates during entrance or drag, Replay after a drop, dropped homes surviving filter changes, and dispose while particles/springs run need explicit tests; hang/leak risk from RAF, ResizeObserver, pointer capture and event listeners is covered by dispose tests.
- **Settings/theme**: `display.reducedMotion` is a shared payload addition (review required) and must normalize safely for old saved settings; OS reduced-motion precedence must stay true. Prototype colours must not leak as hard-coded values; palette/theme refresh must repaint both canvas and legend.
- **Acceptance structure**: the existing spec frames include prototype-only B/C; only row A ships, so B/C stay uncompleted and the spec records the owner's A decision/out-of-scope cleanly.
- **Residuals**: no real-hardware/GPU timing claim until benchmark/evidence is recorded; exact bundle delta replaces the estimate before merge.

## Out of scope

- Production implementation of variants B (Folder Orbits) and C (Reading Atlas), or any A+C/B hybrid; the three prototypes and chooser stay as reference artifacts only.
- `force-graph` (wrapper or dependency) anywhere in the package/lockfile.
- 3D renderer changes, Folders feature/controls changes, new host messages/commands/settings registry/export pipeline/sample-vault generation.
- Publishing, releasing, updating marketplace/docs/website/release tags, or pushing/merging from this MacBook lane; SHITBOX/coordinator owns execution/finish.
- Reading or committing `CREDENTIALS.env`; any billing or workplace-specific examples in mockups, fixtures, docs or screenshots.
- Prototype-only dev strip, comparison chooser changes, or the prototype's synthetic sample vault (production uses the real vault data).

**Execution lane**: worktree `spec-221-graph-2d-return` is local only. Do not run `npm run feature:finish`, merge into `develop`, or push from this lane; stop for coordinator/SHITBOX queue handoff.
