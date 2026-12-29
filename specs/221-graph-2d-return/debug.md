# Debug: spec 221 graph labels hidden, orphan flung, fit off-centre

**Reported**: 2026-12-29 hand-test on the real workspace
`flow-feature-tour` (44 nodes / 128 links: 19 notes, 21 tags, 4 missing
notes, one unlinked root note). Knowledge Graph showed zero labels, one
isolated blue document node away from the main cluster, and a right-shifted /
off-centre main cluster.

## Observed vs expected

- Observed: `zoom` labels mode defaults on (settings `labels: "zoom"`,
  `labelMode` default `"zoom"`), but the 44-node graph at fit zoom rendered
  `0` labels. The unlinked root note `CREDITS.md` sat far outside the main
  bounds; `fitCameraForNodes` centred the enlarged bounds, so the main cluster
  rendered off-centre.
- Expected: the default 2D overview shows readable, collision-managed labels
  at fit zoom (notes ranked above tags/missing; hover/selected always);
  disconnected/orphan notes stay anchored near their folder or within the
  main graph bounds; fit centres the whole graph with padding.

## Reproduction

- Added neutral Playwright fixture `?fixture=orphan` to
  `src/__tests__/playwright/harness/graph-harness.html`: 19 notes (root README
  - unlinked CREDITS, `01_writing` 3, `02_diagrams` 8, `03_office` 4,
    `04_forms` 1, `05_outlines` 1), 21 tags, 4 missing notes, 128 links
    (`44 nodes · 128 links`) with long titles. Titles and folders use neutral
    product shapes (Website Redesign, Q1 Roadmap, Team Handbook, Launch
    Checklist, etc.).
- Baseline bundle `42740e0` on this fixture (`labels-44-before.png`):
  - labels drawn: `0`; notes drawn: `0 / 19` at zoom `139%`;
  - unlinked `CREDITS.md` at `(-34.9, 229.9)` while main bounds ended at
    `y = 4.5`; nearest main node `232.1` graph units away (`2.0 ×` main radius
    `116.1`), outside main bounds;
  - main cluster's screen bounds centre `(640, 205.5)` vs viewport centre
    `(640, 364)` — `158.5 px` off-centre upward.
- After fix (`labels-44-dark.png`): labels drawn `44` (all `19 / 19` notes
  visible), `CREDITS.md` inside main bounds (`nearest 13.5`, `0.12 ×` main
  radius `115.9`), bounds centre `(640, 364)` = viewport centre (`0 px`
  offset), annotated fit zoom `335%` (bounds tightened once the orphan stopped
  stretching them).
- Regression check:
  `npx playwright test src/__tests__/playwright/graph-bloom-layout.spec.ts`
  (also run by `npm run gate` via `@smoke` and by the spec 221 acceptance
  row). It asserts visible note-label count, orphan inside main bounds /
  distance ratio, bounds-vs-viewport centre offset, Replay/reduced-motion fit,
  44-node hover/focus/drag/search/export/Folders/3D, and the 1k-vault label
  cap.

## Root causes

1. **Zero labels by default** (`src/webview/graph-panel/foam/lib/graph-2d-labels.ts`
   before fix): 2D `zoom` mode passed `zoomThreshold = 3 - labels.fade`
   (`3` at default `fade: 0`) to `selectLabels`, whose `zoom` mode only
   admits candidates when `zoom > threshold`. Fit zoom for the 44-node graph
   was `1.39`, so every candidate was filtered out; opacity used the same
   `3` base ramp. Focus mode was different because `selectLabels` always
   admits `focusIds` (highlighted/hovered/selected nodes), so labels rendered
   when a node was focused while the overview at fit rendered none — matching
   the hand-test screenshot with labels visible only in focus mode. The shared
   default `ZOOM_LABEL_THRESHOLD` is `1.2`, and the prototype drew overview
   labels without a zoom gate. The 2D layer now
   anchors `zoom` mode to the viewport fit zoom (`fitZoom * 0.75 * 2^(-fade/2)`,
   ramp `0.25 * fitZoom`) so default `fade: 0` shows labels at fit for any
   vault size, the "Show labels from zoom" slider still works, entrance
   frames fade labels in, and `always` stays distinct. Labels also collided
   against every node's avoid box, so dense clusters dropped note labels;
   nodes are no longer avoid boxes, off-screen boxes are filtered before
   selection, and each label has below/above/right/left fallback boxes tried
   in priority order. Priority gives notes rank above tags/missing (notes >
   tags/missing > degree, with hover/selected/focus-neighbours protected).
2. **Orphan flung off the graph** (`src/webview/graph-panel/foam/lib/graph-2d-simulation.ts`
   before fix): Bloom simulation had folder-target springs (`0.05`) and
   charge (`-repel * 3.5`, distanceMax 520) but no force centring the layout
   and no anchoring for components disconnected from the main link graph.
   The dense linked cluster drifted toward one folder hub while the unlinked
   root note was pushed further off its hub target by charge, landing outside
   the main bounds. Fix: add `forceCenter(0, 0)` for Bloom (matching the
   prototype's default centre force), detect components outside the largest
   linked component (`disconnectedBloomNodes`), give them a `12×` cluster
   anchor, and clamp singleton disconnected nodes inside the main component's
   settled bounds each tick (`clampDisconnectedToMainBounds`, also applied
   after warmup and during force updates). Multi-node detached components keep
   their own anchored layout instead of being flattened onto the main bounds.
3. **Fit off-centre** (`src/webview/graph-panel/foam/lib/graph-2d-framing.ts`
   behaviour was correct; input bounds were not): `fitCameraForNodes`
   centres the bounds of all nodes. With the orphan outside main bounds, the
   camera centred the inflated union and pushed the main cluster off-centre.
   With the orphan bounded inside the main component bounds and `forceCenter`
   active, fit bounds == main bounds and the camera centre matches viewport
   centre while still including the orphan. Regression test asserts the
   whole-graph bounds centre against viewport centre and that the orphan is
   inside main bounds after initial entrance, Replay and reduced motion.

## Why gate/acceptance missed it

- The spec 221 fixture `?fixture=bloom` was a uniform 75-node/218-link graph
  (8 folders, 7 tags, 4 missing, 64 notes) with **no unlinked root note** and
  no dense 19-note/21-tag imbalance; `?fixture=large` explicitly forced
  `labels: "always"` in the test, so default `zoom` label mode was never
  exercised in Playwright.
- Acceptance only checked that the screenshot file existed/hash matched; the
  `overview.png` capture had labels forced/available at a different fixture
  and was never asserted against the default `zoom` setting. No test asserted
  visible label count, orphan bounds, or fit centring.
- Visual baselines (`missing`, `folders`) used tiny graphs whose fit zoom was
  above the hidden `3` threshold, so labels appeared there and hid the
  default-mode defect.
- Prevention: the new `graph-bloom-layout.spec.ts` `@smoke` suite drives the
  44-node/128-link fixture with long labels and an unlinked root note under
  default settings, asserts label count (all notes), orphan bounds/distance
  and fit centre offset, covers Replay/reduced motion/interactions, and
  asserts the 1k-vault default-label cap. It is part of `npm run gate`
  (`test:playwright:smoke`) and the spec 221 acceptance row check.

## Verification

- Focused Jest: `npx jest src/__tests__/webview/graph` (see review.md
  addendum for final gate numbers).
- Focused Playwright:
  `FLOW_PW_PORT=4399 npx playwright test src/__tests__/playwright/graph-bloom-layout.spec.ts`
  plus `graph-bloom.spec.ts`, `graph-polish.spec.ts`.
- Click routing follow-up (2026-12-29 11:37 EST owner hand-test): the
  Knowledge Graph detail panel was removed. Clicking a resolved document/note
  opens it directly via `graph.openNote` (no intermediate card); tags, missing
  notes and synthetic folder hubs only focus the node and its neighbourhood.
  `graph-bloom-layout.spec.ts` asserts `#graphDetailCard` is absent from the
  DOM after a real 44-node click, the `graph.openNote` payload URI, and
  real canvas clicks on a tag, missing note and folder hub focus only with no
  panel or open; `graph-bloom.spec.ts`, `graph-webview.spec.ts` and the E2E
  knowledge-graph spec also assert no panel DOM.
- Screenshots: `specs/221-graph-2d-return/acceptance/graph-2d-return/labels-44-before.png`,
  `labels-44-dark.png`, `labels-44-light.png`, `node-click-44.png` and
  `large-vault-labels.png` (1,035 nodes, 64-label cap). The first
  `labels-44-light.png` was byte-identical to dark because the graph panel
  locks `data-theme` to `dark` by design and `flow.themeUpdate theme: "light"`
  is clamped back to dark; the capture test now forces the Flow light token
  scope in the harness (`data-theme="light"`, `data-theme-preset="flow"`,
  `graph.refreshTheme()`) to prove labels remain readable under light tokens.
  It is a verification capture, not a shipped graph mode; the shipped graph
  stays dark-locked. Both images draw 44 labels and have different hashes.
  `node-click-44.png` captures the 44-node fixture after clicking Website
  Redesign: focus chip and focus arcs, no detail panel in the DOM.
- Review follow-up (2026-12-29): independent flow-review found no blocking
  issues; its three medium findings (multi-node component clamping, offscreen
  primary box winning, zoom/fade semantics) and two low findings (self-link
  isolation check, keyboard-focused label opacity) were fixed and re-reviewed
  as resolved. See `review.md § Regression follow-up (2026-12-29)`.
- Final `npm run gate` result and bundle sizes are recorded in the review.md
  addendum and the final report.
