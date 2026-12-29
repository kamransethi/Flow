# Flow review — spec 221 Constellation Bloom

## Scope

- Base SHA: `2a80ca4` (develop base). Initial reviewed HEAD: `97aa2f6`; final code commits after review: `703ac02`, `bc8ea97` plus docs/acceptance/ADR in the handoff commit.
- Initial reviewed diff: `git diff 2a80ca4..97aa2f6` (code, tests and build budgets; large prototype/reference HTML excluded).
- Trigger: mandatory review — changed `src/shared/payloads/graphPayloads.ts`, build/budget/verify scripts, host webview URI injection (`src/features/flow/graphPanel.ts`), and the nonce/versioned lazy script loader + graph-engine trust boundary (`graphEngineLoader.ts`, `graph-canvas.ts`, `graph-engine.ts`).
- Connected files inspected: loader/CSP nonce + host URI versioning, `scripts/build-webview.js`, `scripts/lib/bundleBudgets.js`, `scripts/verify-build.js`, graph engine core (`graph-2d-canvas-engine.ts`, simulation, bloom, entrance, live drag, input, focus, camera, framing, labels, render, data), shell wiring (`graph-canvas.ts`, `foam-graph.ts`, `graphWebview.ts`, toolbar, settings, detail card), and the new Jest/Playwright coverage.

## Reviewers

- Initial reviewer: fresh bounded subagent session `ses_d3ff21713ffed4uWc5DjWp5Zjc`.
- Focused fix follow-up: fresh bounded subagent session `ses_d3febbb0effdKK6ApGTptdwRTM`.
- Both were report-only (no implementation, no nested agents). This artifact records the reviews; it is not cryptographic proof.

## Findings and resolutions

1. **Medium — stale Bloom homes after a force change** (`src/webview/graph-panel/foam/lib/graph-2d-canvas-engine.ts:502`, with simulation): changing Layout forces restarted the Bloom simulation but left `homeX`/`homeY` at the pre-change layout, so a later drag settle or filter rebuild snapped nodes back and undid the force change.
   - **Resolved** in `703ac02` and `bc8ea97`: Bloom ticks refresh homes, `homesOutdated` preserves moved positions across a filter rebuild, and a same-update `setForces` + `setVisibleGraph` refreshes homes after the new warmup. Regression coverage in `graph2dCanvasEngine.test.ts` (“refreshes Bloom homes after a force change so a filter rebuild does not snap back”).
2. **Low — rebuild during an active entrance left the old camera flight** (`graph-2d-canvas-engine.ts:434-441`).
   - **Resolved** in `703ac02`: finishing an active entrance on data change now cancels the camera tween.
3. **Low — programmatic hover did not repaint labels** (`graph-2d-canvas-engine.ts:554-577`).
   - **Resolved** in `703ac02`: `setHoverNode` marks labels dirty and requests a render.
4. **Low — canvas disconnected before/after engine mount stayed empty** (`graph-canvas.ts:281-310,434-440`).
   - **Resolved** in `703ac02` and `bc8ea97`: `connectedCallback` remounts the engine and reattaches the shadow-keyboard/window Escape interactions; the follow-up found keyboard wiring was not restored and that gap was fixed.
5. **Low — unused `graph-engine.css` emitted** (`graph-engine.ts:5`).
   - **Resolved** in `703ac02`: removed the unused `layers.css` import; a fresh release build emits no `graph-engine.css`.
6. **Low — resize tracks canvas/labels but does not refit the camera** (`graph-2d-canvas-engine.ts:176-197`).
   - **Deferred with rationale**: `ResizeObserver` updates the canvas/label sizes and repaints; auto-refitting on every resize would override the user's current zoom/pan and fight drag/focus framing. Fit still recomputes bounds from the current viewport when requested. No data-loss or contract break.
7. **Follow-up low — same-update force + rebuild before a tick** (`graph-2d-canvas-engine.ts:417`).
   - **Resolved** in `bc8ea97`: `needsFreshHomes` captures homes after the rebuilt simulation's warmup; covered by the extended regression test.

Initial report: no critical/high findings. Follow-up: no blocking findings; medium fix confirmed.

## Tests run

- Focused Jest (graph, graph panels, host URI init, bundle budgets/presence, webview surface chrome, copy guards): passed (360 tests in the graph/host/architecture batch; copy guards 4 passed).
- Graph Playwright on the release bundle (fresh build): `graph-bloom.spec.ts` (9), `graph-webview.spec.ts` (25), `graph-polish.spec.ts` (10) and both graph visual specs — 46 passed.
- Full Playwright once before final fixes: 646 passed, 47 skipped, 11 pre-existing missing-Linux-baseline failures in unrelated `agent-edit-review`/`wikilinks` visual tests.
- `npm run test:visual`: graph visual specs passed (3 passed); 3 pre-existing `agent-edit-review` visual failures remain because macOS/Windows baselines exist but no Linux baselines for that spec.
- E2E `17-knowledge-graph.spec.ts`: updated but not runnable here — no VS Code binary (`/usr/share/code/code`, `/usr/bin/code`, `/snap/bin/code`) and no `FLOW_VSCODE_PATH`; command fails in `helpers/launch.ts` before launching.
- Release build evidence: `graph.js` 915,192 B, `graph-engine.js` 81,473 B, `graph.css` 211,804 B; `force-graph` absent; package/lock unchanged.

## Residual risk

- Canvas2D performance on multi-thousand-node low-end/high-DPR hardware remains unmeasured beyond the 1k+ neutral fixture.
- Real VS Code webview CSP lazy-load and panel interactions need the E2E run on a host with VS Code.
- Stale macOS/Windows graph visual baselines were replaced by fresh Linux baselines in this lane; those platforms must regenerate their graph baselines before comparing screenshots.
- The resize-refit low finding above remains deferred by design.

## Regression follow-up (2026-12-29) — labels hidden, orphan flung, fit off-centre

### Scope

- Base SHA: `42740e0` (origin/develop). Code/test commits reviewed:
  `b75bebe`, `f44a7c7`, `e936f86`, `3ddf372`; docs/acceptance screenshots
  follow in the handoff commit.
- Trigger: mandatory review — changed `src/webview/graph-panel/foam/` shared
  2D graph rendering/layout and the graph sample harness/tests even though the
  wire payloads did not change.
- Reviewer: fresh bounded subagent session
  `ses_d3d624841ffeEFt5JmjXbkS2vN` (`general`), report-only (no implementation,
  no nested agents); first pass reviewed `42740e0..f44a7c7`, follow-up pass
  reviewed `e936f86` fixes. Full gate/visual/E2E not run by the reviewer.

### Root causes (detail in `debug.md`)

1. **Zero labels**: `graph-2d-labels.ts` gave 2D `zoom` mode a threshold of
   `3 - labels.fade` (3 at default `fade: 0`); fit zoom for the 44-node graph
   was `1.39`, so `selectLabels` rejected every candidate. Node avoid boxes
   also dropped labels in dense clusters, and 2D priority favoured tags over
   notes. The layer now uses a fit-relative zoom gate/ramp (`fitZoom * 0.75 *
2^(-fade/2)`), notes rank above tags/missing, and labels try below/above/
   right/left visible fallback boxes.
2. **Flung orphan**: Bloom simulation had folder-target springs (`0.05`) and
   charge but no `forceCenter` and no anchor for components outside the main
   link component; the unlinked root note drifted to `(-34.9, 229.9)` while
   main bounds ended at `y = 4.5`. Bloom now has `forceCenter(0, 0)`, a `12×`
   cluster anchor for disconnected components, and singleton disconnected
   nodes are clamped inside the main component's settled bounds each tick.
3. **Off-centre fit**: `fitCameraForNodes` centred the bounds of all nodes;
   with the orphan outside main bounds the inflated union pushed the main
   cluster to screen bounds centre `y = 205.5` vs viewport centre `364`
   (`158.5 px` off). After the orphan fix, bounds == main bounds, screen
   bounds centre == viewport centre (`0 px`), and annotations zoom to `335%`
   on the 44-node fixture.

### Why gate/acceptance missed it

- The spec 221 Playwright fixture (`?fixture=bloom`) was uniform 75 nodes with
  no unlinked root note; the large fixture forced `labels: "always"`, so
  default `zoom` mode was never tested. No assertion checked visible label
  count, orphan bounds, or fit centring.
- `acceptance:verify` checks that the linked screenshot exists and its hash
  matches; the previous `overview.png` showed a different fixture/capture
  state with labels visible, so the stale/default-mode defect passed.
- Small visual fixtures (`missing`, `folders`) fit above the hidden `zoom > 3`
  threshold, masking the default-mode failure.

### Prevention

`src/__tests__/playwright/graph-bloom-layout.spec.ts` <!-- lint-docs-ignore -->
(`@smoke`) runs the neutral 44-node/128-link fixture (19 notes, 21 tags, 4
missing, 1 unlinked root orphan, long titles) at default settings and asserts
note labels visible, orphan inside main bounds and near the main radius, and
bounds-centre == viewport-centre offset `< 32 px`; it also covers Replay,
reduced motion, hover/focus/drag/search/export/Folders/3D and the 1k-vault
default 64-label cap. The spec 221 acceptance row check runs both
`graph-bloom.spec.ts` and `graph-bloom-layout.spec.ts`, and the suite is part
of `npm run gate` (`test:playwright:smoke`).

### Findings and resolutions

1. **Medium — disconnected multi-node components clamped node-by-node**
   (`graph-2d-simulation.ts:144-172`): clamping every detached component into
   the main box could flatten/jitter a larger unlinked cluster.
   - **Resolved** in `e936f86`: only singleton disconnected nodes are clamped;
     multi-node detached components keep their own layout under the stronger
     anchor (covered by a unit test).
2. **Medium — offscreen primary label box won over visible fallbacks**
   (`graph-2d-labels.ts:150-183,207-216`): a node at the viewport edge could
   select an offscreen primary box and waste a label slot.
   - **Resolved** in `e936f86`: candidate boxes are filtered to viewport
     intersections before selection; focused labels pick the first visible box
     (covered by an edge test).
3. **Medium — `zoom` and `always` identical, fade slider dead in 2D**
   (`graph-2d-labels.ts:208-216,241-278`): the Labels control and "Show labels
   from zoom" UI silently did nothing in 2D while working in 3D.
   - **Resolved** in `e936f86`: zoom mode uses a fit-relative threshold/ramp
     and the engine passes `fitZoom`; entrance uses always-mode with entrance
     label alpha; `always` and `hover` remain distinct.
4. **Low — alternate-box test only asserted call count**
   (`graph2dLabels.test.ts:194-202`).
   - **Resolved** in `e936f86`: asserts different y coordinates for the two
     labels.
5. **Low — self-link could classify a singleton as detached**
   (`graph-2d-simulation.ts:153-159`).
   - **Resolved** in `3ddf372`: self-links ignored when detecting isolated
     nodes.
6. **Low — keyboard-focused label could fade out below zoom threshold**
   (`graph-2d-labels.ts:248-256`).
   - **Resolved** in `3ddf372`: `keyboardFocusActive` joins `focusActive`
     (covered by a unit test).
7. **Low (deferred) — multi-node detached components are not clamped and can
   still enlarge fit bounds.**
   - **Deferred with rationale**: clamping them node-by-node caused review
     finding 1; their `12×` cluster anchor plus `forceCenter` holds their
     folder layout near centre. Real vaults with multiple large detached
     clusters remain a residual to measure.

### Follow-up tests run

- Focused Jest `src/__tests__/webview/graph`: `270 passed` (32 suites).
- Focused Playwright on release/debug bundle: `graph-bloom-layout.spec.ts`
  (5), `graph-bloom.spec.ts` (9), `graph-polish.spec.ts` (10), graph visual
  specs (2) — all passed.
- `acceptance:verify` for spec 221 row `2d-variant-a` passed with fresh
  screenshots under `specs/221-graph-2d-return/acceptance/graph-2d-return/`
  (`labels-44-before.png`, `labels-44-dark.png`, `labels-44-light.png`,
  `large-vault-labels.png`; graph panel remains locked dark by design).
- Release bundle: `dist/graph.js` 915,420 B (42740e0: 915,353 B; +67 B),
  `dist/graph-engine.js` 83,635 B (was 81,473 B; +2,162 B),
  `dist/graph.css` 211,986 B (unchanged).
- Full `npm run gate` run on the final committed HEAD; result recorded in the
  session handoff / final report.

## Detail-panel removal follow-up (2026-12-29)

### Scope

- Base SHA `db01513`; reviewed code commit `bad2469` (detail-panel removal,
  direct document open, focus-only non-note routing, symmetric focus framing,
  dead detail code/CSS/tests removed), fix commit `c9a0009` (missing-node click
  and non-note routing coverage); docs/acceptance/evidence/screenshots follow
  in the handoff commit.
- Trigger: mandatory review — shared Knowledge Graph shell across 2D/3D/
  Folders, host open-note contract, and removed panel/click behaviour.
- Reviewer: fresh bounded subagent session
  `ses_d3d47ab66ffeVWaqgaOvl7mqzs` (`general`), report-only (no implementation,
  no nested agents); follow-up pass inspected `bad2469..c9a0009`.

### Findings and resolutions

1. **High — stale missing-node test expected the removed panel**
   (`src/__tests__/webview/panels/graphPolishPanel.test.ts:369-390`): it
   dispatched a missing-node click and expected `Create note`, which now lives
   only in the issues tray.
   - **Resolved** in `c9a0009`: the test asserts the missing click focuses the
     node with no panel/open/create, then opens the issues tray and exercises
     `Create note`; the resolved-note test asserts direct `graph.openNote` and
     no create. Reviewer confirmed the fix (`13/13` in that file).
2. **Low — keyboard Enter/Space focus handoff** (`graph-canvas-keyboard.ts:49-53`,
   `graphWebview.ts:698`, `graphPanel.ts:103`): Enter/Space emits node-click,
   so keyboard activation opens a document note and editor focus moves to the
   note; Esc/arrows then need the graph refocused.
   - **Accepted disposition**: keyboard activation is the keyboard equivalent
     of a node click and opens directly; moving focus to the opened note is the
     same result as mouse open, with no new payload or host contract. Residual
     driver hand-test: 3D keyboard-Enter then focus-lock Esc flow needs a click
     back on the graph.
3. **Low — non-note real-click coverage** (`graphUx.test.ts:307-329`): routing
   was unit-tested with synthetic events only.
   - **Resolved** in `c9a0009`: `graph-bloom-layout.spec.ts` clicks a real tag
     (`planning`), missing note (`style-guide`) and folder hub
     (`folder:/workspace::01_writing` in Folders mode) and asserts focus only,
     no `graph.openNote`, and no `#graphDetailCard`.
4. **Low — doc/process drift** (working tree): task checkboxes, ADR 0041's
   mention of the detail card, and uncommitted acceptance evidence.
   - **Resolved** in the docs handoff commit: ADR 0041, spec/plan/tasks/
     checklist/debug/acceptance and spec 183 acceptance updated; screenshots
     and `acceptance:verify` evidence committed.

### Follow-up tests run

- Focused Jest graph + panels + host: `55 suites, 523 tests passed`
  (including `graphPolishPanel.test.ts`, `graphUx.test.ts`,
  `graphPanelDark.test.ts`, graph unit suite and `graphPanelHost.test.ts`).
- Focused Playwright: graph-bloom-layout (6 passed, 1 capture skip),
  graph-bloom (9), graph-webview (25), graph-polish (10),
  wikilinks-integration (17) — all passed on the debug bundle before release
  capture; final acceptance row check on the release bundle: 15 passed,
  1 skipped.
- `acceptance:verify` refreshed spec 221 (screenshot `node-click-44.png` and
  production-surface hashes) and spec 183 (shared `graphWebview.ts` changed);
  fresh light-token capture `labels-44-light.png` differs from
  `labels-44-dark.png` in md5 and both show 44 readable labels.
- `modelerHandler.test.ts` in isolation: `16 passed`.
- Full `npm run gate` result and release bundle sizes are recorded in the
  final handoff/report.

### Residual risk

- Real VS Code keyboard-Enter focus handoff above (accepted).
- Light-token screenshot is a harness verification of label readability; the
  shipped graph panel remains dark-locked by design.
- No real-hardware Canvas2D performance claim changed by this follow-up.
