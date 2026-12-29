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
