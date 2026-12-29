# Frame acceptance — graph-2d-return

Spec: specs/221-graph-2d-return/spec.md
Mockup: specs/221-graph-2d-return/graph-2d-return.html
Manifest: specs/221-graph-2d-return/acceptance/graph-2d-return.frames.json
Created: 2026-12-26

| Frame / menu | Owning production surface | Concrete change | Test / check | Fresh screenshot | Status |
| --- | --- | --- | --- | --- | --- |
| 2d-variant-a — Constellation Bloom | `src/webview/graph-panel/foam/lib/graph-2d-canvas-engine.ts`, `src/webview/graph-panel/foam/lib/graph-2d-bloom.ts`, `src/webview/graph-panel/foam/lib/graph-2d-entrance.ts`, `src/webview/graph-panel/foam/lib/graph-2d-live-drag.ts`, `src/webview/graph-panel/foam/lib/graph-2d-render.ts`, `src/webview/graph-panel/foam/lib/graph-2d-labels.ts`, `src/webview/graph-panel/foam/components/graph-canvas.ts`, `src/webview/graph-panel/foam/foam-graph.ts`, `src/webview/graph-panel/graphWebview.ts`, `src/webview/graph-panel/graphToolbar.ts`, `src/webview/graph-panel/graphSettings.ts`, `src/webview/graph-panel/graphSettingsSheet.ts`, `src/webview/graph-panel/graphEngineLoader.ts`, `src/features/flow/graphPanel.ts`, `src/shared/payloads/graphPayloads.ts` | Replace the 2D Three.js renderer with the lazy direct-`d3-force` Canvas2D Constellation Bloom engine: folder hubs on a ring around the golden tag hub, bloom entrance with halo and `Replay entrance`, persisted Reduced motion, Foam hover/focus arcs and particles, alive spring drag, 64-label large-vault layer, palette-mapped colours, and preserved search/toolbar/export/detail card/Folders depth/3D behaviour; follow-up regression fixes default overview labels, orphan bounds and centred fit on the 44-node/128-link fixture (`debug.md`). | `FLOW_PW_PORT=4399 npx playwright test src/__tests__/playwright/graph-bloom.spec.ts src/__tests__/playwright/graph-bloom-layout.spec.ts` | `specs/221-graph-2d-return/acceptance/graph-2d-return/overview.png` | complete |
| 2d-variant-b — Folder Orbits | | | | | todo |
| 2d-variant-c — Reading Atlas | | | | | todo |

## Required items

### 2d-variant-a — Constellation Bloom

- [x] **1. Constellation Bloom overview on a neutral sample vault** — Production Canvas2D renders the neutral 64-note / 7-tag / 4-missing fixture (75 nodes, 218 links) in the Flow dark shell (header search, counts, Export/Settings, legend, bottom toolbar, detail card). Folder constellations sit on a ring around the central golden tag hub with legend-matched palette colours, gold tags, dashed coral `(missing)` notes and readable labels; no prototype dev strip, Folders/3D toasts or sample-vault creator are shipped.
- [x] **2. Bloom entrance, halo, fades and Replay entrance** — On first 2D open the camera starts zoomed on the busiest folder (~255%) while notes collapse on their folder hubs and tags sit near the origin; halo rings expand, clusters ease out with stagger, the camera pulls back to fit and labels/links fade in. `Replay entrance` repeats from current home targets; `bloom-entrance.png` captures the entrance mid-bloom.
- [x] **3. Reduced motion and persisted settings** — Graph settings has a persisted **Reduced motion** checkbox ORed with the OS media query; it snaps entrance/camera, disables particles and settles drag. Existing **Link spark flow** maps to `linkFlow`; settings save through the host; Flow theme refresh repaints canvas and legend.
- [x] **4. Hover and selection focus** — Hover lights the hovered node and neighbours, dims unrelated nodes, draws curved blue outbound / amber backlink arcs with travelling particles and a pointer-following tooltip, and clears on leave. Click or search selection opens the detail card and focus chip, frames the neighbourhood, dims others and keeps arcs/particles; detail-card link rows refocus; background click, Esc, Reset and F clear focus and fit; Ctrl/Cmd+F keeps search keyboard navigation. `focus.png` captures the focused note, arcs, chip and card.
- [x] **5. Alive spring drag and large vault** — Dragging moves the node under the pointer while linked neighbours follow damped home/link springs; on release the dropped node keeps its new home, neighbours return home, fit bounds update, drag never focuses, and the spring layer settles and idles. A neutral 1k+ fixture settles, idles its RAF and caps non-focused labels at 64.
- [x] **6. Lazy engine, Folders depth, 3D and export** — First 2D/Folders mount injects one build-versioned nonce-bearing `graph-engine.js`, caches the load across 2D/3D switches and shows Retry on failure. Folders keeps depth rings through the engine, 3D renderer/files stay untouched, zoom/Fit/Reset/Export PNG work, `force-graph` is absent and `package.json`/`package-lock.json` are unchanged.

### 2d-variant-b — Folder Orbits

- [ ] B — Folder Orbits
- [ ] Open B — Folder Orbits in a full window
- [ ] Live preview of prototype B — Folder Orbits
- [ ] Flow dark Knowledge Graph shell (header, search, counts, export/settings, legend, detail card, toolbar, prototype strip) renders with the 64-note / 7-tag / 4-missing sample vault (75 nodes, 218 links)
- [ ] Overview lays out folder hubs on a ring with notes on two deterministic orbits, dotted guide rings, folder pills above each hub and tags orbiting the centre
- [ ] Entrance starts as one horizontal row of beads under a close camera, peels notes out to their folder orbits while the camera pulls back to fit, then fades in guide rings, folder pills and links; Replay entrance repeats it
- [ ] Hover lights the hovered node and neighbours and hides folder pills (others dim, straight incident blue outbound / amber backlink links + sparks, cleared on leave); focus frames the selected node and neighbours, dims others and guide rings, hides folder pills, and draws straight blue outbound and amber backlink links with travelling particles plus the detail card and focus chip
- [ ] Background click, Esc, Reset and F clear focus and return to fit; search, hover tooltip, spring drag (linked neighbours follow and settle back to their orbit homes, dropped node keeps its home), zoom, settings toggles, Export PNG and Folders/3D toasts work

### 2d-variant-c — Reading Atlas

- [ ] C — Reading Atlas
- [ ] Open C — Reading Atlas in a full window
- [ ] Live preview of prototype C — Reading Atlas
- [ ] Flow dark Knowledge Graph shell (header, search, counts, export/settings, legend, detail card, toolbar, prototype strip) renders with the 64-note / 7-tag / 4-missing sample vault (75 nodes, 218 links)
- [ ] Overview lays out an open, generously spaced force layout with no cluster pull and 13px semi-opaque label pills behind labels, gold tag labels and dashed missing rings
- [ ] Entrance starts from an aligned compact grid under a ~1.6× camera, sweeps nodes diagonally to the atlas layout as the camera pulls back to fit, then fades in links and label pills; Replay entrance repeats it
- [ ] Hover lights the hovered node and neighbours (others dim, curved blue outbound / amber backlink links + sparks, 13px pill labels, cleared on leave); focus frames the selected node and neighbours, dims others, draws curved blue outbound and amber backlink links with travelling particles and 13px pill labels, and shows the detail card and focus chip
- [ ] Background click, Esc, Reset and F clear focus and return to fit; search, hover tooltip, spring drag (linked neighbours follow and settle home, dropped node keeps its home), zoom, settings toggles, Export PNG and Folders/3D toasts work
