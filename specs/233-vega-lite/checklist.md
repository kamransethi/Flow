# Requirements checklist: vega-lite

- [x] Spike evidence report, measurements JSON, host twin SVG and screenshots are tracked under this spec folder.
- [x] D1–D4 recommendations with spike evidence are recorded in `spec.md`; owner approval is pending and the spec stops at plan approval.
- [x] Scope is MVP only; Phase 2 items are listed and not built; no implementation, dependency change, publish or M8ven work in the scaffold step.
- [x] Local commits `3e6bbb5` and `97a1002` preserved; spec 232 untouched; `CREDENTIALS.env` never read; model unchanged.
- [ ] Every requirement has a numbered FR id and an AC that a check verifies.
- [ ] Plan names the test layer and the files or areas touched.
- [ ] Tasks cover every FR (and AC) and are checked before Status: Implemented.
- [ ] D1–D4 answered by the owner before their slices start.
- [ ] Registry row (kind side-bundle, fence/aliases per D1, `.vl.json`) generated via `generate:diagram-registry`; `lint:diagram-registry` green.
- [ ] Lazy webview chunk + Node side bundle built with exact pins, budgets green, `verify-build.js` checks present, THIRD_PARTY_LICENSES BSD-3-Clause ×4, update-dependencies caps.
- [ ] Policy module used by webview, host twin, resolver and agent tools: interpreter `{ast:true}`, deny-all loader, embedOptions/config strip, caps, watchdog, error taxonomy, no spec HTML sinks.
- [ ] Airgap Playwright test: zero outside requests, zero CSP violations, `Function` throwing render passes, malicious fixtures neutralised; CSP self-test recorded.
- [ ] Fence + `.vl.json` file + linked preview render identical chart; save fidelity byte-preserved; editor dirty/save/revert/external-change/hot-exit; viewer source Apply/zoom/fit.
- [ ] Inline values + local CSV/TSV/JSON/GeoJSON work offline; data-file save re-renders; remote/file/absolute/escape/symlink/protocol-relative/data:/unsupported blocked with named in-card errors.
- [ ] Light/dark/high-contrast screenshots; description aria-label + missing-description hint; tooltip + selection/brush + bound inputs; resize debounced; finalize leak test green; >5k marks canvas fallback with visible note.
- [ ] Export SVG/PNG from card; Word/PDF/HTML contain host-twin static SVG with description label; agent validate/get/syntax parity with renderer.
- [ ] Insert templates with descriptions; docs + feature-tour sample; THIRD_PARTY_LICENSES; changelog; ADR + catalog.
- [ ] Whole-surface chrome/status/theme invariant and visual acceptance rows; `flow-review`; full `npm run gate` green; no publish, no M8ven GitHub App/badge/email.
