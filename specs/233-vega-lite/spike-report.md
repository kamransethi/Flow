# Vega-Lite spike evidence report

**Spec**: [spec.md](spec.md)
**Date**: 2026-12-28
**Status**: Spike complete; MVP implementation stops at plan approval (D1–D4)
**Scope**: Throwaway probes only. No production source, dependency, message contract or schema changed; committed evidence is this report, `evidence/spike-measurements.json`, the host-twin SVG samples and the screenshots under `specs/233-vega-lite/evidence/`. Local commits `3e6bbb5` and `97a1002` stay ahead of `origin/develop`; spec 232 was not touched; no publish/M8ven work; `CREDENTIALS.env` was never read.

## Verdict

Vega-Lite is viable as a **bundled, lazy, direct compile + View engine with a Node host twin and one shared security policy** — not as an external CLI and not as `vega-embed`. All five Phase 0 questions have working evidence:

1. **Bundle**: direct browser chunk **851,404 bytes minified** (828.9 KiB) vs `vega-embed` glue **914,321 bytes** (892.9 KiB); host twin **848,561 bytes**. Direct is 62,917 bytes smaller and stays well under the 1.5 MB stop threshold. VSIX delta: **+280,108 bytes** for the lazy chunk, **+575,112 bytes** with the host twin (inserted into the published v2026.12.2701 VSIX).
2. **CSP/interpreter**: bar, line and scatter render under `default-src 'none'`, nonce-only scripts, no `unsafe-eval`, no `connect-src`, with `window.Function` replaced by a throwing proxy and `vega.parse(..., { ast: true })` + `expressionInterpreter`: **0 `Function` calls, 0 CSP violations, 0 outside requests**, all three charts drawn. A separate page-script CSP self-test confirmed native `eval`, native `Function` constructor, inline scripts, remote scripts and `fetch` are all blocked.
3. **Headless**: the Node side bundle compiles and returns static SVG with **no DOM and no native canvas** on Node **24.12.0** and the extension-host target **20.20.2** (`document`, `window`, `OffscreenCanvas`, `HTMLCanvasElement` all `undefined`, 0 `Function` calls). `toImageURL('png')` fails without a browser canvas (`CanvasRenderer is missing a valid canvas or context`), so PNG export stays in the webview.
4. **Interaction**: tooltip escaping, interval brush selection, container resize, light→dark theme switch, 25-cycle finalize leak check (0 connected listener/timer/rAF/ResizeObserver/DOM/style-sheet growth) and 10k timing all work; **Canvas fallback above 5,000 marks** is justified (10k SVG is 2.39 MB and 10,154 DOM nodes vs 2 nodes Canvas).
5. **Data/loader**: host-resolved local CSV/TSV/JSON rows render offline under the strict CSP with zero outside requests; 5 MB / 50,000-row caps and named rejections work for remote, `file:`, `data:`, absolute, escape and unsupported paths. Two surprises must shape the MVP: Vega **silently swallows** deny-all loader rejections for `data.url` (renders an empty chart), so the webview policy must reject remaining `data.url` before compile; and deny-all `sanitize` makes all href clicks inert (including https), so Flow must own https-only host-confirm href handling.

Environment: Windows, Node v24.12.0 and v20.20.2 (via `npx node@20`), system Chrome 159.0.8154.113 driven by Playwright 1.64.1 at 1120×860 (headless). Timings are single-run observations, representative not guarantees. Chrome headless via Playwright was used because the cached Playwright browser revision differed; Flow's own Playwright config also targets system Chrome.

## Q1 — Bundle size: direct vs vega-embed, VSIX delta

Exact installed pins: `vega-lite` 6.5.0, `vega` 6.4.5, `vega-interpreter` 2.3.6, `vega-tooltip` **2.0.1** (current latest; the earlier "1.x" note is superseded — 2.0.1 is BSD-3-Clause and uses `innerHTML` through its escaping `escapeHTML` sanitizer), `vega-embed` 8.0.1 (comparison only). Build: esbuild 0.28.2, bundle + minify + tree-shaking, IIFE target es2020 (Node twin: CJS target node20), no sourcemaps.

| Bundle | Minified bytes | KiB | gzip −9 bytes | brotli bytes |
| --- | ---: | ---: | ---: | ---: |
| Direct engine (compile + parse/View + interpreter + tooltip) | 848,828 | 828.9 | 295,652 | 249,947 |
| Direct browser glue (engine + Flow card render/theme/deny loader) | **851,404** | **831.4** | 296,700 | 251,065 |
| `vega-embed` 8.0.1 browser glue (embed + vega + vega-lite) | **914,321** | **892.9** | 318,741 | 269,328 |
| Node host twin (CJS, no tooltip/browser glue) | **848,561** | **828.7** | 295,561 | 250,032 |

- Direct browser glue is **62,917 bytes (6.9%) smaller** than the `vega-embed` path and 0.57× the 1.5 MB stop threshold. Flow's own glue adds only ~2.6 KB over the engine-only bundle.
- `vega-embed` 8.0.1 sanity render under the same strict CSP with `ast: true` and `actions: false`: succeeded in 46.4 ms, 0 actions menu, 0 Function calls, 0 CSP violations, 0 outside requests — a valid fallback, but larger and still needs `usermeta.embedOptions` stripping and Flow's theme/export/loader overrides.
- **VSIX delta** measured by inserting each built bundle into the published v2026.12.2701 VSIX (baseline 37,917,425 bytes; zip DEFLATE level 6, the VSIX's own compression): webview lazy chunk only **+280,108 bytes** (38,197,533 → +273.5 KiB); webview + Node side bundle **+575,112 bytes** (+561.6 KiB). `vega-embed` lazy chunk delta for comparison: +302,066 bytes.
- Proposed budgets from these baselines (+10% rounded up to the next KiB, per `scripts/lib/bundleBudgets.js` policy): webview `vega-engine.js` ≤ **936,960 bytes**; `dist/side-bundles/vega-engine.js` ≤ **933,888 bytes**. These are well inside the existing budget framework and leave no engine bytes in `webview.js`/`sheet-panel.js`.

## Q2 — CSP, interpreter and the Function-throw proof

Test page CSP mirrors `webviewShell` strictness (`buildWebviewCsp` shape): `default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'nonce-…'; img-src 'self' data: blob:; font-src 'self' data:;` — nonce-only scripts, **no `unsafe-eval`**, **no `connect-src`** (falls back to `default-src 'none'`). The nonce'd page bootstrap replaces `window.Function` with a Proxy whose `apply` and `construct` throw and count calls; no instrumentation of the chart library itself. Render path: `compile({...spec, config}).spec` → `parse(vgSpec, undefined, { ast: true })` → `new View(runtime, { expr: expressionInterpreter, loader: denyAllLoader, renderer: 'svg' })` → `view.tooltip(handler.call).initialize(el).runAsync()`.

| Chart | Compile ms | Parse ms | Render ms | Total ms | SVG size (w×h) | Accessible container |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| Bar (5 bars) | 14.1 | 9.6 | 28.8 | 52.5 | 173×359 | `role="graphics-document"`, `aria-label` = description |
| Line (30 points) | 7.0 | 2.6 | 7.8 | 17.4 | 356×349 | same |
| Scatter (24 points) | 2.7 | 3.8 | 12.4 | 18.9 | 419×349 | same |

- **`Function` throws, chart still draws**: 0 Function calls/throws across all renders; zero CSP violations; zero outside requests.
- **CSP self-test** (separate nonce'd page script, not CDP eval): `eval("1+1")` → `EvalError` ("…violates … because 'unsafe-eval' is not an allowed source"); native `Function` constructor → `EvalError`; dynamically appended inline script did not run; remote script blocked (`script-src-elem`); `fetch("https://example.com/data.csv")` → rejected ("Failed to fetch") with a `connect-src`/`default-src 'none'` violation. The five expected violations were recorded on that self-test page only.
- **evidenced render**: [light bar/line/scatter under CSP](evidence/spike-light-bar-line-scatter.png) shows the three charts and badge counters ("Function throw: 0 calls", "CSP violations: 0").
- Vega Vue/Lite expression constructs cannot call `Function`: a transform `Function('return 1')()` failed at compile/parse (`Illegal callee type: CallExpression`); `window.location.href` failed (`Unrecognized signal name: "window"`), both with 0 Function calls.

## Q3 — Headless Node side bundle (no DOM, no native canvas)

The host twin compiles with the same policy and renders SVG via `view.toSVG()` with `renderer: 'none'` and a deny-all loader, bundled with esbuild as CJS target node20. The only build concession: `vega-canvas`'s `node` export is `await import('canvas')` at top level, which esbuild cannot bundle to CJS and which fails when native `canvas` is absent. The headless twin needs no canvas, so the build aliases `vega-canvas` to its DOM-guarded browser build (official package file); the bundle then has no top-level await and no canvas dependency.

Node versions tested: **v24.12.0** and **v20.20.2** (the side-bundle target is node20; VS Code `engines.vscode ^1.95.0` extension host is Node 20.x). No `document`/`window`/`OffscreenCanvas`/`HTMLCanvasElement` in either run; 0 `Function` calls under a throwing proxy.

| Spec | Node 24 total ms | Node 20 total ms | SVG bytes | SVG paths |
| --- | ---: | ---: | ---: | ---: |
| Bar (4 bars) | 65.9 (22.5 compile / 16.5 parse / 26.9 render) | 54.1 (20.4 / 13.9 / 19.8) | 8,653 | 14 |
| Line (100 points) | 20.0 (4.0 / 4.0 / 12.0) | 18.7 (3.8 / 3.9 / 11.0) | 10,686 | 11 |
| Scatter (60 points) | 23.6 (3.2 / 5.2 / 15.2) | 25.2 (2.7 / 5.4 / 17.1) | 28,625 | 83 |
| Host-resolved CSV (6 rows → 5 bars + null) | 20.2 (3.6 / 5.2 / 11.4) | 26.4 (4.8 / 6.2 / 15.3) | 18,159 | 50 |

- **No native canvas**: `view.toImageURL('png')` rejects in both Node versions with `CanvasRenderer is missing a valid canvas or context`; `vega-canvas` `canvas(10,10)` returns `null`. PNG export therefore stays in the webview; the host twin is static SVG only.
- **ESM interop**: all Vega packages are ESM-only (`"type": "module"`, `exports` with `default` only; `vega` imports `package.json` with `with { type: "json" }`). Direct ESM imports rendered fine on Node 24.12.0 and Node 20.20.2 (same 7,061-byte SVG), despite `vega-lite` 6.5.0 declaring `engines.node >= 22` for its CLI tooling. For Flow's CJS side-bundle pattern, esbuild bundles ESM → CJS with the `vega-canvas` alias; `require('vega')` directly from a raw Node process fails (`require() cannot be used on an ESM graph with top-level await`), so always load the side bundle rather than the package.
- **Accessibility**: browser initialization sets `role="graphics-document"` and `aria-label` = `description` on the chart container (verified in the CSP run), and Vega SVG emits per-axis/mark ARIA labels. Raw headless `toSVG()` has **no root `aria-label`/`role`**; the host twin must inject `role="img"` + `aria-label` from the spec `description` for exported static SVG.
- Sample static SVG files: [host-twin-bar.svg](evidence/host-twin-bar.svg), [host-twin-csv.svg](evidence/host-twin-csv.svg).

## Q4 — Interaction, tooltip, selection, resize, theme, finalize, 10k timing

All interaction probes ran under the strict CSP with the throwing `Function` proxy and deny-all loader; each recorded 0 Function calls, 0 CSP violations, 0 outside requests.

### Tooltip (vega-tooltip 2.0.1)

- Hovering a bar showed `#flow-vega-tooltip.visible` with a table (`month` / `revenue`, formatted `125,000`). A datum label containing `<img src=x onerror=window.__xss=1>` rendered as escaped text (`&lt;img …&gt;`), 0 child `<img>` elements, `window.__xss` undefined. One adopted stylesheet is created and reused because all charts share tooltip id/style id — per-card ids would leak one `document.adoptedStyleSheets` entry each (do not do that).
- Screenshot: [tooltip](evidence/spike-tooltip.png).

### Selection / brush

- A scatter with `params: [{name: "brush", select: {type: "interval", encodings: ["x","y"]}}]` started with `view.signal("brush") = {}`; dragging across the plot produced `{spend: [14.33, 100], conv: [13.67, 73.67]}`, brush store tuple count 1 and 2 brush rect elements; selection styling applied.
- Screenshot: [brush selection](evidence/spike-brush-selection.png).

### Container resize

- `width: "container"` compiles to `autosize: {type: "fit-x", contains: "padding"}` plus `width` signal `containerSize()` and both `window:resize` + `container:resize` events. Vega's own `ResizeObserver` handled a 640 px → 380 px card change: view width changed within **5.3 ms**, SVG width updated (606 → 346), width signal events settled at 2 with no further events after 950 ms (quiet, no loop).
- Burst test: 8 rapid card-width changes emitted **16 width signal updates** and 9 resize renders — Vega does not debounce. The MVP card should debounce burst resizes (theme switch is already cheap: **12.5 ms** including dispose + re-render).
- Screenshot: [resized card](evidence/spike-resize.png).

### Theme switch

- Light→dark re-render: **12.5 ms**; axis label fill changed `#3b4048` → `#c9d1d9`; colour-encoded bar fill changed `#009E73` → `#00C29A` from the Flow palettes. A spec `config.range.category: ["#CC79A7"]` overrode the category palette (`#CC79A7`), while `background` stayed `transparent` and `font` stayed Flow's Inter stack (D3 recommended behavior). **Gap found**: a chart with no colour encoding kept Vega's default `#4c78a8` for bars; Flow's generated config must map the default mark colour (rect/line/symbol) to the theme palette.
- Screenshot: [dark theme](evidence/spike-dark-theme.png).

### Finalize leak check (25 create → render → finalize → remove cycles)

Instrumented `EventTarget.prototype.addEventListener/removeEventListener`, `setTimeout`/`setInterval`/`requestAnimationFrame` (+ cancels), and wrapped `ResizeObserver`; one warmup cycle absorbed one-time setup.

| Metric | Before | After 25 cycles | Delta |
| --- | ---: | ---: | ---: |
| Active listeners on connected targets (window/document/DOM) | 0 | 0 | **0** |
| Listeners on detached SVG nodes | 3 | 78 | +75 (3 per view) |
| Active timers / intervals / rAF / ResizeObservers | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | **0** |
| DOM nodes | 16 | 16 | **0** |
| Adopted stylesheets | 1 | 1 | **0** |
| Tooltip divs | 1 | 1 | **0** |

- Each finalized view leaves 3 listeners (`href`, tooltip show/hide) on its own SVG element (`vega-scenegraph` SVGHandler adds them in `initialize`; `view.finalize()` does not remove them). They are on the detached SVG node that the card clears from the container and are collected with it — no listener remains on any connected target. The MVP dispose must call `view.finalize()` **and** clear the container; the leak test asserts zero connected growth and documents the 3-per-node GC behavior.
- Average cycle 6.7 ms (min 5.0, max 11.5 ms including render). Hover-then-finalize hides the shared tooltip div (it remains as one reusable hidden element).
- Bug avoided: shared tooltip id/style id keeps `adoptedStyleSheets` stable at 1.

### 10k timing and canvas threshold

| Chart | Renderer | Rows / marks | Compile ms | Parse ms | Render ms | Total ms | SVG bytes | DOM nodes | Symbol marks |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Line 10,000 rows | SVG | 10,000 rows | 11.6 | 7.0 | 84.2 | **102.8** | 150,253 | 104 | 0 (1 line path) |
| Scatter 1,000 points | SVG | 1,000 marks | 3.0 | 4.1 | 26.0 | 33.1 | 252,930 | 1,154 | 1,004 |
| Scatter 5,000 points | SVG | 5,000 marks | 2.7 | 2.8 | 65.9 | 71.4 | 1,202,788 | 5,154 | 5,004 |
| Scatter 5,000 points | Canvas | 5,000 marks | 2.9 | 2.1 | 50.0 | 55.0 | — | 2 | — |
| Scatter 10,000 points | SVG | 10,000 marks | 5.2 | 2.9 | 173.5 | 181.6 | 2,389,778 | 10,154 | 10,004 |
| Scatter 10,000 points | Canvas | 10,000 marks | 3.3 | 1.7 | 75.9 | 80.9 | — | 2 | — |
| Scatter 20,000 points | Canvas | 20,000 marks | 7.1 | 2.1 | 175.2 | 184.4 | — | 2 | — |

- **Threshold evidence**: above 5,000 marks SVG grows linearly in bytes and DOM nodes (~1.2 MB / 5,154 nodes at 5k; 2.39 MB / 10,154 nodes at 10k) while Canvas stays at 2 DOM nodes and is faster from 5k upward. **Canvas fallback at >5,000 marks** with a visible "canvas mode: mark-level screen-reader labels not available" note is justified; SVG stays default for crisp export, ARIA and viewer zoom. 10k-row line charts are fine in SVG (~103 ms) because the row count is data, not marks.
- Screenshot: [10k canvas fallback](evidence/spike-10k-canvas-fallback.png).

## Q5 — Loader deny-all, host-resolved local data, caps and rejection messages

### Pinned webview loader

`denyAllLoader` rejects `load`, `sanitize`, `file` and `http` (and sets `fileAccess: false`). The host resolver prototype replaces local `data.url` with `data.values` before the spec reaches the webview; all browser probes with host data made **zero outside requests** and **zero CSP violations**.

### Host resolver prototype (caps 5 MB / 50,000 rows)

CSV (RFC 4180 quoted fields, CRLF, header row, typed numbers/booleans/null, blank-line skip), TSV and JSON array-of-objects tested; `.csv` 221 bytes / 6 rows resolved to typed rows including a quoted `"North, East"` and a `null` revenue.

| `data.url` / input | Outcome | Message |
| --- | --- | --- |
| `../data/sales.csv` (relative from note folder, inside workspace) | **ok** — 6 typed rows injected, `url`/`format` removed | — |
| `https://example.com/data.csv` | `data-blocked` | Remote data URL is blocked in this workspace: … |
| `http://example.com/data.csv` | `data-blocked` | Remote data URL is blocked in this workspace: … |
| `//example.com/data.csv` | `data-blocked` | Protocol-relative or network path is blocked: … |
| `file:///C:/secret.csv` | `data-blocked` | file: URL is blocked; use a workspace-relative path: … |
| `data:text/csv;base64,…` | `data-blocked` | data: URL is blocked; use inline data.values: … |
| `javascript:alert(1)` | `data-blocked` | Unsupported URL scheme is blocked: … |
| `C:\secret\data.csv` | `data-blocked` | Absolute path is blocked; use a workspace-relative path: … |
| `/etc/passwd` | `data-blocked` | Absolute path is blocked; use a workspace-relative path: … |
| `../../outside-workspace.csv` | `data-blocked` | Data path escapes the workspace: … |
| `../data/missing.csv` | `data-not-found` | Data file not found: … |
| `../data/many.csv` (50,001 rows, 688,915 B) | `data-too-large` | Data file has 50001 rows; the cap is 50000 rows: … |
| `../data/huge.csv` (5,442,927 B) | `data-too-large` | Data file is 5442927 bytes; the cap is 5242880 bytes: … |
| `../data/plain.txt` | `data-blocked` | Unsupported data file type ".txt": … |

- Symlink escape: creating a symlink needed Windows developer privilege in this environment (`symlinkCreated: false`), so the symlink-out path is covered by the `realpath` check design and must have a dedicated test (skipped with a clear note when the OS twice denies symlink creation). A symlink fixture is included in the MVP test plan.
- Host-resolved CSV rendered in the browser (5 bars from 6 rows, 1 null; timings 12.1 compile / 9.5 parse / 30.0 render / 51.6 ms total) next to an in-card `data-blocked` error card; screenshot: [host CSV + blocked error](evidence/spike-host-csv-and-blocked-error.png).

### Security fixtures and surprises under the deny-all loader

| Fixture | Result under direct glue + strict CSP | Required MVP policy |
| --- | --- | --- |
| `usermeta.embedOptions` (`actions`, `renderer`, `mode`, `loader`) | stripped; SVG rendered; 0 `.vega-actions`; no override | Strip before compile (tested) |
| `mark.href = javascript:…` / `href` value | no anchor in SVG; scenegraph item href exists; clicking it did **not** run `javascript:`; URL unchanged; 0 XSS | Flow owns click → host confirm; allow https only (deny-all makes even https inert) |
| `href` field with `javascript:` value | no anchor/href; string appears only inside escaped `aria-label` text | Same; optional strip of link field in default aria labels |
| remote image mark (`https://evil.example/pixel.png`) | 1 `<image>` with empty `xlink:href` and 0×0 size; 0 outside requests | Host resolves local images via data URI; allowlist-only sanitize or defer remote; local `data:` images are also rejected by a fully deny-all sanitize |
| `config.loader` / `config.expression` | stripped; 5 bars rendered | Strip keys before merge; Flow config wins safety keys (D3) |
| transform `Function('return 1')()` | error `Illegal callee type: CallExpression`; 0 calls | Keep interpreter + caps + error taxonomy |
| transform `window.location.href` | error `Unrecognized signal name: "window"`; 0 calls | same |
| `data.url: https://evil.example/data.csv` sent without host resolution | **rendered an empty chart with 0 marks, 0 data rows, no error, no request** | Webview policy must pre-scan and reject any remaining `data.url` with named `data-blocked` before compile |
| tooltip HTML (`<img onerror=…>`) | escaped text, 0 `<img>`, no XSS | Escaping sanitizer + shared tooltip id |

Screenshot: [security fixtures](evidence/spike-security-fixtures.png).

## Works / gaps / MVP requirements folded in

| Area | Spike result | MVP requirement |
| --- | --- | --- |
| Bundle | Direct 851,404 B, host twin 848,561 B; embed 914,321 B | Lazy chunk + side bundle, budgets 936,960 / 933,888 B, no engine in main webview, pins + minor caps |
| CSP/interpreter | Strict CSP + interpreter + throwing Function: 0 calls/violations/requests | Always `{ast:true}` + `expressionInterpreter`, no `unsafe-eval`, no connect; airgap test + CSP self-test |
| Headless | Node 20.20.2 / 24.12.0 CJS twin with `vega-canvas` browser alias; PNG needs canvas | Host twin CJS target node20, static SVG with injected `description` aria-label, PNG webview-only |
| Interaction | Tooltip, brush, resize (~5 ms), theme (~12.5 ms), 10k timing, canvas threshold | Tooltip escaping + shared id, brush/bounds native, debounce resize bursts, theme config from tokens (default mark colour mapped), canvas >5k marks with note |
| Finalize | 0 connected leaks; 3 detached SVG listeners per view GC with node | `finalize()` + clear container + shared tooltip id; leak test |
| Data | Host CSV/TSV/JSON + caps + named errors; Vega swallows loader error → empty chart | Host resolver + watcher, webview pre-scan reject `data.url`, error in-card with source visible |
| Security | embedOptions/config/expression/href/image/tooltip neutralised; href inert under deny-all | One shared policy module, strip keys, https-only host-confirm clicks, local image data-URI allowlist, tooltip escaping |
| Accessibility | Container aria-label from description works; raw SVG lacks it | Description on container + exported SVG; missing-description hint; templates include description; `aria:false` guidance for dense layers |

## Risks and residuals

- System Chrome 159 was used for the browser probes (the Playwright cached revision did not match the installed `@playwright/test` 1.64.1; Flow's own config also uses system Chrome). Electron/VS Code webview Chromium is older; re-run the airgap/interaction suite inside the real extension host/Playwright harness during implementation.
- Timings are single-run on this machine; production budgets should be re-measured on release build and the `bundleBudgets.js` comment updated.
- The Windows symlink escape case could not be created without privilege; keep a dedicated test with a skip note if OS policy denies symlinks.
- Vega-Lite's declared Node `>=22` is for its CLI; the host twin ran on Node 20.20.2, but verify against the exact VS Code extension-host Node on release and keep the side bundle CJS/node20-targeted.
- `vega-tooltip` 2.0.1 is newer than the assessment's "1.x" note; pin 2.0.1 and re-verify tooltip/escape tests on upgrade.
- Deny-all loader rejects `data:` images and all hrefs; local image marks are only possible with a narrow host-injected allowlist (or deferred). This is a security-positive default and must be explicit in the policy module and tests.
- The spike proved the engine works; implementation still needs editor lifecycle, watcher debounce, export collector changes, agent parity fixtures, canvas fallback note/accessibility and whole-surface chrome tests.

## Reproducibility notes

Throwaway probe code and scratch fixtures lived in the gitignored scratch area and are removed before commit; no production source, `package.json`, build script, message contract or schema changed in this step. Committed evidence under `specs/233-vega-lite/evidence/` is the measurements JSON, the two host-twin SVG samples and eight screenshots. Probe steps: esbuild minified builds of direct/embed/host-twin entries; Node headless runs on Node 24.12.0 and 20.20.2; a local HTTP server serving strict-CSP pages exercised by Playwright (system Chrome); a Node host resolver over generated workspace fixtures with caps and rejection matrix. Pins and environment versions are recorded above and in [spike-measurements.json](evidence/spike-measurements.json).
