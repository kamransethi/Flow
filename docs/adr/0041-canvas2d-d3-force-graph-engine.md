---
id: "0041"
title: "Canvas2D d3-force knowledge-graph engine and lazy 2D bundle"
status: active
date: 2026-12-28
---

# ADR 0041 — Canvas2D d3-force knowledge-graph engine and lazy 2D bundle

## Rule

- **2D is Canvas2D over direct `d3-force`.** The 2D Knowledge Graph draws with the Canvas2D API and `d3-force` 3.0.0 already in `devDependencies`; it does not restore `force-graph` or add a rendering wrapper.
- **The 2D engine ships as a lazy bundle.** The host passes a build-versioned `graph-engine.js` URI in `FLOW_GRAPH_INIT`; the graph webview injects one nonce-bearing script on the first 2D/Folders mount, shares the load promise, shows a loading/error state with Retry, and keeps the shell, settings and 3D view usable without it.
- **One contract, one shell.** `graph-2d-renderer.ts` is an adapter over the engine, preserving the `foam-graph.ts` prop/event contract and `graph-canvas.ts` public methods. 3D files stay untouched; Folders keeps its depth-ring layout through the engine.
- **Colours and copy are shared.** Every canvas and legend colour comes from the `--graph-*` tokens and palette helpers; layouts are deterministic from a fixed seed; fixtures and copy stay neutral. Folders/2D/3D remain real production switches, without prototype-only toasts or dev strips.
- **Reduced motion is a persisted setting.** `display.reducedMotion` is additive in `GraphViewSettings`, normalized on restore, ORed with the OS media query, and snaps entrances/camera, disables particles and settles drag.

## Enforcement

`src/__tests__/playwright/graph-bloom.spec.ts`, `graph-webview.spec.ts`, `graph-polish.spec.ts`, `graph-folder-view.visual.spec.ts`, `graph-missing-note.visual.spec.ts`, `src/__tests__/e2e/17-knowledge-graph.spec.ts`, `src/__tests__/webview/graph/graph2d*.test.ts`, `graphEngineLoader.test.ts`, `src/__tests__/features/flow/graphPanelHost.test.ts`, `src/__tests__/architecture/bundleBudgets.test.ts`, `webviewSurfaceChrome.test.ts`, `scripts/verify-build.js`, `scripts/lib/bundleBudgets.js`, and `npm run lint:specs` / `lint:acceptance`.

## Why

The bespoke WebGL 2D renderer added spec 184 but the owner asked for the Foam-style opening, hover neighbourhood, focus arcs and alive drag that the `force-graph` prototypes showed. The prototype comparison chose Variant A Constellation Bloom built directly on `d3-force`, which removes the wrapper and lets the 2D path render crisp constant-screen-size nodes and labels on Canvas2D. Splitting the engine into a lazy bundle keeps the always-loaded graph shell smaller (`graph.js` dropped from 975,774 B to 915,192 B in the 2026-12-28 release build) and pays the 81,473 B engine only when 2D or Folders opens; 3D and the shell still load without it. Keeping one guarded contract preserves search, direct note open (no detail panel after the 2026-12-29 spec 221 follow-up), keyboard navigation, theme refresh and export while Folders and 3D stay as shipped.

## Consequences

- First 2D/Folders open adds one versioned script request; a missing or blocked engine shows the existing status error and Retry path.
- The 2D view can differ in crispness and performance from WebGL on very large or high-DPR vaults; constant screen-space sizing, quadtree collide, off-screen culling, a 64-label non-focus cap and demand-driven RAF bound the cost, with multi-thousand-node low-end hardware left to measure.
- Visual baselines and hover/focus snapshots change with the Canvas2D engine; baselines must be regenerated per platform.
- The prototype B (Folder Orbits) and C (Reading Atlas) directions stay reference artifacts only.

## Alternatives rejected

- Restoring `force-graph` or another wrapper: adds a dependency the direct `d3-force` engine does not need.
- Keeping Three.js for 2D: larger bundle and a second renderer path for the same view.
- Eagerly bundling the engine into `graph.js`: every graph open (including 3D and the shell) would pay the 2D engine bytes.
- Rendering 2D with synthetic-vault prototype data: production must read the real workspace graph and palette.
