# Tasks: graph-2d-return

**Input**: [spec.md](spec.md), [plan.md](plan.md)
**Status**: Approved by Kamran 2026-12-28 22:15 EST (G1–G4); implementation on APPSERV lane.

## Phase 1: Approval and seam

- [x] T001 Confirm owner approval of the plan and its G1–G4 defaults (pure Variant A, direct `d3-force`, lazy engine split, settings mapping, Folders/3D unchanged); record the approval and the owner's Variant A decision in `spec.md` before touching production code.
- [x] T002 Add the new lazy webview build entry for the 2D canvas engine, expose it as a global factory, add the budget in the build budget registry, the presence/symbol check in `scripts/verify-build.js`, the knip entry and the excluded-chunk classification in the webview surface chrome architecture test; keep the graph shell entry covered.
- [x] T003 Pass a versioned engine URI from `src/features/flow/graphPanel.ts` into the graph webview init, add the single nonce-aware loader to the graph webview/canvas shell (cache promise, loading state, error/retry, no duplicate injection), and update the Playwright graph harness plus panel-loader tests.
- [x] T004 Rewrite `src/webview/graph-panel/foam/lib/graph-2d-renderer.ts` as the adapter over the lazy canvas engine preserving the existing `foam-graph.ts` / `graph-canvas.ts` prop, event and public-method contract; keep 3D files and `graph-canvas-3d.ts` untouched.

## Phase 2: Canvas engine and Constellation Bloom

- [x] T005 Implement the d3-force + Canvas2D engine core: deterministic simulation with warmup scaling, camera pan/zoom/tween, constant screen-space nodes, links, particles, hover/click/drag input, pointer capture, resize observer, theme refresh, PNG export and complete dispose; delete the Three.js-only 2D scene and shaders and their obsolete tests.
- [x] T006 Build the Constellation Bloom layout: folder hubs on a ring ordered by node count, notes clustered near their folder hub, tags as the central golden hub, missing notes assigned to their source folder, and a deterministic seed; map all colours through the shared `--graph-*` palette/directory-colour path so nodes and legend agree and no prototype hex literals remain.
- [x] T007 Keep Folders structure mode on its existing depth-ring layout and controls through the new engine; prove the depth-force path and folder/missing/tag filters still work without Bloom choreography.
- [x] T008 Implement the Bloom entrance: collapsed starts on folder hubs with tags near the origin, busiest-folder start camera, halo rings, cluster-by-cluster ease-out stagger, camera pullback to fit, labels/links fade; add `Replay entrance` (2D only) that restarts from current home targets and settles folded state.
- [x] T009 Add the persisted `Reduced motion` setting (shared payload type, defaults/normalization, settings sheet checkbox, OR with the OS media query); snap entrance/camera, disable particles and settle drag instantly under reduced motion; cancel camera tweens on real gestures.
- [x] T010 Implement Foam-style hover and selection focus on the engine: union focus set, dim unrelated nodes, curved blue outbound / amber backlink incident arcs with travelling particles, pointer-following tooltip, label focus, leave clears hover; selection opens detail card + focus chip and frames the neighbourhood; background click, Esc, Reset and F clear to fit; keep Ctrl/Cmd+F search keyboard navigation and detail-card link refocus.

## Phase 3: Controls, drag and large vaults

- [x] T011 Wire the production controls: keep zoom, Fit, Reset, Export PNG, existing `Link animation` as the Link spark flow control, settings sheet reduced-motion toggle, and Replay entrance; keep Folders/2D/3D switches working with no prototype toasts; verify Flow theme changes repaint canvas and legend.
- [x] T012 Implement alive spring drag: home tether plus damped home/link springs, dragged node follows pointer, linked neighbours follow and return home, dropped node keeps its new home, fit bounds update on release, no focus change, cancels entrance/tween, settles and stops; test replay/filter interactions.
- [x] T013 Implement the large-vault layer: label priority hover > selected > focus neighbours > tags > degree, cached text widths, spatial-hash collision boxes, off-screen culling, 64 non-focused label cap, constant screen-space node/label sizing, precomputed adjacency/link indexes, quadtree collide and demand-driven RAF idling; add a neutral 1k+ node benchmark/fixture test.

## Phase 4: Verification and acceptance

- [x] T014 Update/add Jest tests for engine loader and host URI init, bloom layout/entrance determinism, palette/legend agreement, label priority/collision, spring drag, settings normalization, dispose and bundle budget/presence checks; update the existing graph renderer tests for the new module split.
- [x] T015 Update/add Playwright tests for Bloom entrance, Replay, reduced motion, hover/focus/arcs/tooltip/detail card/chip/clear paths, drag springs, controls/export, lazy engine load and large-vault fixture; update graph visual snapshots and the real-VS Code E2E knowledge-graph spec; use neutral sample copy only.
- [x] T016 Run focused Jest, `npm run test:playwright`, `npm run test:visual`, and `npx playwright test --config playwright.e2e.config.ts src/__tests__/e2e/17-knowledge-graph.spec.ts`; fix regressions and run mandatory `flow-review` for shared payload/build/trust-boundary changes. (Blocked only on the E2E command: no VS Code binary in this Linux lane; Jest, graph Playwright/visual, full Playwright run and flow-review completed.)
- [x] T017 Measure release bundle sizes (`npm run build:webview:release`), record `graph.js` / `graph-engine.js` / `graph.css` deltas and update `scripts/lib/bundleBudgets.js` comments/budget (measured +10% KiB) plus spec evidence; confirm `force-graph` absent and package/lockfile unchanged.
- [x] T018 Update `specs/221-graph-2d-return/spec.md` (decision and out-of-scope for B/C, status out of Draft), write ADR 0041 via `npm run adr:new` and regenerate the ADR catalog, update `CHANGELOG.md`; fill only the Variant A row and required items in `specs/221-graph-2d-return/acceptance/graph-2d-return.md`, capture fresh screenshots under `specs/221-graph-2d-return/acceptance/graph-2d-return/`, and run `npm run acceptance:verify -- specs/221-graph-2d-return/acceptance/graph-2d-return.md`. <!-- lint-docs-ignore -->
- [x] T019 Check off tasks/checklist as proofs pass, run full `npm run gate` green on the committed HEAD, record the session handoff/branch note; stop without `feature:finish`, merge, push or publish (coordinator/SHITBOX handoff only).

## Follow-up (2026-12-29 owner hand-test)

- [x] T020 Remove the Knowledge Graph detail panel and route node clicks: resolved documents open directly (`graph.openNote`), tags/missing/folder hubs focus only; delete dead detail-card code/CSS/tests (keep the issues tray); add per-kind unit tests and a 44-node click E2E asserting no panel DOM.
- [x] T021 Recapture `labels-44-light.png` with a genuine light token scope (distinct hash from dark, labels readable), capture `node-click-44.png`, update spec/plan/checklist/acceptance/debug/review docs, rerun focused tests + flow-review + full gate, refresh acceptance evidence.
