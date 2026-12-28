# Flow performance / lazy-loading spike report (spec 235)

**Spec**: [spec.md](spec.md) (provisional 235; 234 reserved for D2 hybrid)
**Date**: 2026-12-28
**Status**: Phase 0 spike complete; stops at plan approval (G1-G4). No production implementation.
**Trigger**: Kamran approved 2026-12-28 16:19 EST: "Approve performance spike, spec 235 first", against the 2026-12-28 performance/lazy-loading assessment.

Machine: Windows 11, AMD Ryzen 5 5600X (6C/12T), 32 GB RAM, Node v24.12.0, VS Code 1.151.1 (extension v2026.12.2701), extension host target Node 20. Chrome 159.0.8154.113 (Playwright 1.64.1, headless). All timings are single-run observations unless stated; they are evidence, not guarantees. Evidence JSON and harness scripts are under [evidence/](evidence/).

## Verdict

The assessment's P0 ordering holds: the cost is eager JS and retained webviews, not D2/Graphviz/Vega-Lite. The spike produced working evidence for every Phase 0 question:

1. **Per-tab JS**: plain Markdown tab JS drops from **10,105,567 bytes** (webview.js 4,610,766 + mermaid.min.js 5,494,801) to **4,610,766 bytes** by loading Mermaid on demand (5,494,801 bytes / 54.4% saved). A dynamically injected Mermaid script with the reused page CSP nonce rendered a diagram with **0 CSP violations**. Current `mermaid.ts` calls `initializeMermaid()` at module load, so P0 must make initialization lazy before removing the tag.
2. **Cache-bust**: `?v=Date.now()` defeats caching on every tab. Stable build-versioned URLs reused cached webview.js/css on the second load (0 asset requests; 213 ms vs 509 ms) while Date.now URLs re-fetched both assets every load (492 ms, 483 ms).
3. **Eager JS**: current eager JS is **13,179,819 bytes** (extension 3,074,252 + webview 4,610,766 + Mermaid 5,494,801). Proposed single gate: **<=6,000,000 bytes** total eager JS in `bundleBudgets`/`verify-build`: 7,685,018 after P0, 5.81 MB projected at P1 (extension <=1.2 MB + webview 4.61 MB).
4. **Retain policy**: dropping `retainContextWhenHidden` for Markdown preserves content + dirty via TextDocument, and a prototype using `vscode.getState/setState` restores scroll + selection, but **undo is lost** on webview recreation (same-view undo works). Keep retain for unsaved-transient editors (PDF annotations, drawing, spreadsheet/Sheets, modelers, OFK canvas/OFK file); read-mostly panels can drop after policy implementation.
5. **Activation/index/heap**: real VS Code activation 1434 ms (probe 1542 ms); launch-to-editor ~5.7 s plain/mermaid/OFK; real 10k-note full index 73.1-75.6 s (132-137 files/s), 1k 4.9-5.6 s; typing during the 10k index stayed at 3.5-10.5 ms round-trip / 3.5-26.2 ms rAF; 10 retained tabs cost 233.9 MB renderer heap vs 184.1 MB with retain off (Tab process working set 1,339 MB vs 1,161 MB).

## Method and scope

- Pure evidence spike: no production source, dependency, schema, message contract or budget changed. Temporary uncommitted patches for the retain-off/prototype runs (`retainContextWhenHidden: false` in `MarkdownEditorProvider` and ~25 lines of view-state save/restore in `src/webview/editor.ts`) were reverted before commit; `git diff` is clean except the new spec folder.
- Harness scripts:
  - [evidence/harness/metafile-audit.cjs](evidence/harness/metafile-audit.cjs): runs esbuild with the release build options (`write:false`, `metafile:true`) and writes [evidence/bundle-metafile-audit.json](evidence/bundle-metafile-audit.json). Release dist sizes matched the script output (webview 4,610,766, extension 3,074,252).
  - [evidence/harness/mermaid-prototype.mjs](evidence/harness/mermaid-prototype.mjs): local HTTP server + system Chrome under a `webviewShell`-shaped CSP (`default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'nonce-...'; img-src 'self' data: blob:; font-src 'self' data:;`) serving the real `dist/webview.js`, `dist/webview.css`, `dist/mermaid.min.js`; writes [evidence/mermaid-prototype.json](evidence/mermaid-prototype.json).
  - [evidence/harness/index-benchmark.ts](evidence/harness/index-benchmark.ts): bundled with esbuild to Node; runs `GraphDatabase` + `indexVaultFiles` (KG path) and per-file `indexDocumentContent` + `resolveLinks` + save (wikilink path) over generated 1k/10k-note vaults, sampling event-loop lag; writes [evidence/index-benchmark.json](evidence/index-benchmark.json).
  - Real VS Code runs used Playwright driving the installed VS Code with the extension development path, fresh temporary workspaces, and read the extension's Flow output log + Show Running Extensions activation metric; results are in [evidence/vscode-measurements.json](evidence/vscode-measurements.json) and [evidence/retain-state-proof.json](evidence/retain-state-proof.json). Those throwaway driver scripts were not committed; the measurement JSON records the probes and raw log lines.
- Note: PowerShell redirected the first index benchmark output as UTF-16; it was normalized to UTF-8 JSON, and all evidence JSON files parse.

## Q1 - Bundle metafile audit

Release build measured 2026-12-28 (current develop including spec 231 changes):

| Bundle | Bytes | Decimal MB | Notes |
| --- | ---: | ---: | --- |
| `dist/webview.js` | 4,610,766 | 4.61 | one IIFE per Markdown tab |
| `dist/webview.css` | 451,284 | 0.45 | per Markdown tab |
| `dist/mermaid.min.js` | 5,494,801 | 5.49 | unconditionally loaded script tag today |
| `dist/extension.js` | 3,074,252 | 3.07 | single CJS host bundle |
| Plain-tab JS today | 10,105,567 | 10.11 | webview.js + mermaid.min.js |
| Eager JS today | 13,179,819 | 13.18 | extension.js + webview.js + mermaid.min.js |

### Webview.js ranked contributors (bytes in output, metafile)

| Package / app area | Bytes | Why eager today |
| --- | ---: | --- |
| `@ironcalc/workbook` | 601,322 | statically imported via `contentRenderers/spreadsheetRenderer.ts` -> `ironCalcEmbed.tsx`; only needed for spreadsheet fences |
| `react-dom` (+ React) 211,115 | 211,115 | settings overlay/React pulled in through the main bundle (dynamic import inlined by IIFE) |
| `@codemirror/view` (+ state/commands/language) | 202,231+ | code/mermaid/diagram source editors in main bundle |
| `@bpmn-io/form-js-viewer` + `@bpmn-io/form-js-editor` | 194,565 + 162,852 | form card dynamic import inlined by IIFE |
| `lowlight` | 173,059 | `common` grammar set built in `editor.ts` |
| `src/webview/extensions` | 188,140 | all node/content renderers registered statically |
| `src/webview/core` | 164,951 | editor core |
| `re2js` | 152,487 | pulled transitively in main bundle |
| `src/webview/features` | 119,074 | barrel statically imports every feature |
| `src/webview/utils` | 104,668 | editor utilities |
| `@tiptap/core` | 102,709 | editor core |
| `src/webview/icons` | 100,972 | Phosphor/Font Awesome glyph modules |
| `prosemirror-view` | 99,344 | editor core |
| `@camunda/feel-builtins` | 78,526 | form/feel stack |
| `@lezer/javascript` | 77,823 | lowlight JS grammar |
| `markdown-it` | 76,141 | markdown path |
| `luxon` | 72,374 | form-js dependency |
| `js-yaml` | 58,613 | frontmatter |
| `src/webview/chrome` | 57,664 | chrome |
| `temporal-polyfill` | 57,316 | transitive |

`src/webview/features/index.ts` is a side-effect barrel importing 32 feature modules. The **unique eager bytes attributable to those barrel imports are 327,033 bytes** (metafile closure tracing; dependencies also reachable directly from `editor.ts` excluded). Largest unique roots: `inspector/inspectorFeature.ts` 198,090 B, `emojiPicker.ts` 41,855 B (includes `emoji-picker-element` 39,062 B), `image/dragDrop.ts` 23,126 B, `keyboardShortcuts.ts` 10,767 B, `auditSection.ts` 6,617 B, `linkPreviewTooltip.ts` 4,828 B. Converting the barrel to lazy loaders is the P1 webview-trim lever, alongside moving the 601 KB IronCalc workbook and ~357 KB form-js packages out of the main bundle.

### Extension.js ranked contributors (bytes in output, metafile)

| Package / app area | Bytes | Note |
| --- | ---: | --- |
| `@turbodocx/html-to-docx` | 1,276,496 | 41.5% of extension.js; `documentExport.ts` uses `await import(...)` but esbuild CJS inlines it |
| `@oozcitak/dom` | 161,160 | DOCX XML stack |
| `src/core/graph` | 109,856 | graph/database/query modules |
| `src/features/flow` | 84,834 | wikilink/flow commands, indexing adapter |
| `src/editor/handlers` | 84,805 | editor message handlers |
| `entities` | 77,665 | HTML entity data (DOCX/HTML stack) |
| `htmlparser2` | 65,842 | HTML parsing stack |
| `js-yaml` | 58,369 | frontmatter/YAML |
| `flexsearch` | 52,843 | full-text search index |
| `xmlbuilder2` | 52,785 | DOCX XML building |
| `pako` | 46,740 | DOCX/zip compression |
| `sql.js` | 43,877 | graph SQL engine JS glue |
| `jszip` | 43,791 | DOCX/office zip |
| `@oozcitak/url` | 41,411 | DOCX stack |
| `character-entities` | 35,745 | HTML entity stack |
| `html-entities` | 35,653 | HTML entity stack |
| `src/features/home` | 28,190 | home panel |
| `micromark-core-commonmark` | 27,548 | markdown |
| `@ironcalc/wasm-xlsx` | 27,523 | xlsx host glue |
| `readable-stream` | 25,438 | DOCX/zip stream |

The metafile also lists dynamic/require imports that remain in the single CJS output: `documentExport.ts -> @turbodocx/html-to-docx` (the 1.28 MB stack), `aiHandler.ts -> features/ai/explainHandler.ts + prompts.ts`, `xlsxHost.ts -> @ironcalc/wasm-xlsx`, `spellChecker.ts -> nspell/dictionary-en-us` — esbuild defers execution but not parse/bytes in one bundle. P1 host side bundles target these first.

## Q2 - Mermaid on-demand prototype and cache-bust

### Mermaid on demand (Chrome, strict CSP, real dist assets)

| Page | JS loaded | Network bytes / files | Block ready | CSP violations | Result |
| --- | ---: | --- | --- | ---: | --- |
| Before (current HTML: unconditional Mermaid tag + webview.js) | 10,105,567 | webview.js 4,610,766 + mermaid.min.js 5,494,801 | 456 ms load | 0 | Mermaid render probe succeeded (SVG 29,979 B) |
| After - plain note (webview.js only) | **4,610,766** | webview.js only | 344 ms load | 0 | No Mermaid request; `hasMermaid=false`; current webview.js throws `Cannot read properties of undefined (reading 'initialize')` from top-level `initializeMermaid()` |
| After - Mermaid note (host detected fence, script tag present) | 10,105,567 | both scripts | 402 ms load | 0 | Mermaid render probe succeeded (SVG 29,979 B) |
| After - webview-requested relay (plain load, then dynamically created `<script nonce>` appended) | 4,610,766 initial, then Mermaid on request | initial webview.js only; injection loads mermaid.min.js with reused nonce | initial 4.61 MB load; render after injection | 0 | Injection succeeded (`hasMermaid=true`), render probe succeeded (SVG 29,979 B) |

Findings for P0:
- Removing the unconditional tag costs 10,105,567 -> 4,610,766 bytes (54.4% less JS) on every plain Markdown tab. Render/loading timing difference in this headless run is modest (456 vs 344 ms parse/eval/load single run), but each tab also avoids retaining 5.49 MB of parsed Mermaid in memory.
- CSP nonce reuse works for both host-injected tags (note detected from document text) and webview-requested relay injection (the BPMN preview-loader pattern in `src/webview/core/modelerPanelSync.ts`).
- `src/webview/extensions/mermaid.ts` currently imports the shim `mermaid` (mapped to `globalThis.mermaid`) and calls `initializeMermaid()` at module top level. P0 must make the Mermaid module lazy/queue renders until the engine is present and add a skeleton/error card. This is the only blocker found for G1.

### Cache-bust `?v=Date.now()` vs build-versioned URL

Same Chrome, local server with immutable cache headers, two loads per sequence, server request log + Resource Timing:

| Sequence | Load 1 | Load 2 | Asset requests on load 2 |
| --- | --- | --- | --- |
| Stable `?v=spike235-build` | 509 ms, requests webview.css + webview.js | 213 ms | **0** (memory/disk cache) |
| `?v=Date.now()` (current `MarkdownEditorProvider` lines 446/494-495) | 492 ms, requests both with unique v | 483 ms, requests both with new unique v | **both re-fetched** |

Current code also uses the same `Date.now()` token for `webview.css`. P0 should use a build-versioned token (extension version + build date/hash) so same-build tabs reuse cached resources and V8 code cache; release version changes invalidate naturally. This measurement confirms cache-path behavior, not a byte-level V8 code-cache hit count (residual).

## Q3 - retainContextWhenHidden-off proof (real VS Code)

A long Markdown note (350 paragraphs, 91,813 chars) with a marker paragraph and an edited dirty paragraph was hidden by opening `other.md` and shown again; disk content stayed unchanged throughout. Three builds/runs (temporary patches reverted afterwards):

| Run | Hidden frames | Scroll before -> after | Selection before -> after | Edit content after | Dirty after | Undo after reopen | Same-view undo baseline |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Retain ON (production) | 2 (long + other) | 1400 -> 1400 | `SELECTION_MARKER_PARAGRAPH` -> same | preserved | dirty | edit removed (undo works) | before true -> after false |
| Retain OFF baseline | 1 (other only; long destroyed) | 1400 -> **0** | marker -> **empty** | preserved | dirty | **edit still present (undo lost)** | before true -> after false |
| Retain OFF + prototype getState/setState | 1 | 1400 -> **1400** | marker -> **`ELECTION_MARKER_PARAGRAPH ` (26 chars at restored positions)** | preserved | dirty | **edit still present (undo lost)** | before true -> after false |

Prototype details: saved `{scrollY: 1400, anchor: 34401, head: 34427}` via `vscode.setState` on scroll/selection; restore required a `ready` guard — without it, initialization selection updates overwrote the saved state before restore. Restoring ProseMirror selection positions and focusing the editor restored a 26-character selection; the synthetic DOM-range selection test showed a 1-character boundary skew (`ELECTION_MARKER_PARAGRAPH `), which real user/ProseMirror selections should not have. Disk had no edit; VS Code tab showed dirty; TextDocument carried content + dirty across webview recreation.

Conclusions for the retain policy:
- **Markdown**: content + dirty survive via TextDocument. Scroll + selection survive only with webview state persistence (prototype proves feasible). Undo history does **not** survive webview destruction. Therefore G2 recommends dropping retain for Markdown only with an explicit undo strategy (persist ProseMirror history, or accept/documented reset); do not simply flip the flag.
- **Safe to drop retain (read-mostly / reconstructable; source evidence)**:
  - Markdown editor after the state/undo work above.
  - `flow.htmlOutline` (`.html`/`.htm`): header comment states TextDocument is source of truth, VS Code owns dirty/save/revert/undo/hot exit; reload from document.
  - Office viewer (`.docx`/`.pptx`): read-only bytes loaded from file URI; no webview-owned unsaved state found.
  - Settings panel (`openSettingsPanel`): snapshot from config, writes via handlers; no unsaved document model.
  - Graph panel / Flow Home / Skills library panels: derived from workspace/index lists; drop loses only transient viewport/filter state (verify Skills drafts before switching).
- **Keep retain (unsaved transient state in webview or proven risk)**:
  - PDF viewer: code comment + `pdfViewerApp.ts` document that highlights/free-text edits live in pdf.js `annotationStorage` in the webview until save; destroying the webview loses them.
  - Drawing/Excalidraw custom editor and drawing note panel: scene/edit state lives in webview; save writes at save time.
  - Spreadsheet/XLSX custom editor and Flow Sheets panel: webview model/active edit state; undo/selection and dirty model are webview-owned until serialization.
  - BPMN/DMN/form modelers (`modelerPanel.ts`, diagram custom/CLI editors): modeler state/undo in webview; edits sync via host but transient modeler state is not proven rebuild-safe.
  - OFK canvas (`.openflow.json`) and OFK file editor: canvas/editing state in memory.
  - Other panels opened via `openFlowPanel` (spreadsheet block full-editor panel, diagram viewer, excalidraw block handler) should keep retain until individually proven.

## Q4 - Activation, first open, indexing and tab heap (real VS Code)

### Cold activation and first .md open

| Metric | Value | Method |
| --- | ---: | --- |
| Show Running Extensions activation | 1434 ms (probe run 1542 ms) | settled launch, command palette -> Running Extensions |
| ExtHost activation log line -> first Flow log line | 274 ms | `exthost.log` activation event `onCustomEditor:flow.editor` to first Flow log |
| Launch -> plain.md editable | 5656 ms | Playwright from before `electron.launch`; includes VS Code startup |
| Launch -> mermaid.md editable | 5804 ms | same |
| Launch -> ofk.md editable | 5686 ms | same |
| Editable -> Mermaid block visible | 4 ms | after `.ProseMirror` visible (current eager Mermaid) |
| Editable -> OFK block visible | 35 ms | after `.ProseMirror` visible |
| First full index, 1 note | 1.2-1.3 s | Flow log `Index complete: 1 files in ...` |

The ~5.7 s launch-to-editor time is dominated by VS Code startup and single-run variance; block rendering added only single-digit to tens of ms after the editor card mounted. More runs are needed for stable percentiles (residual).

### Knowledge-graph + wikilink indexing

Real VS Code full index (extension host, temp workspace, `.md` files with wikilinks):

| Vault | Files | Flow log index time | Rate | Ext host working set after | Flow log `Note index ready` |
| --- | ---: | ---: | ---: | ---: | --- |
| 1k | 1001 | 4,855-5,553 ms (two runs) | 180-206 files/s | ~319-320 MB | immediate (~5 ms after index start) |
| 10k | 10,001 | 73,148-75,603 ms (two runs) | 132-137 files/s | 406 MB (563 MB peak first run) | immediate (~5 ms) |

Node synthetic benchmark (same shared engine code, unbundled Vite-free esbuild bundle, temp vault, `indexVaultFiles` / per-file wikilink path):

| Vault | DB open | KG full index | KG CPU user/system | Wikilink index | Wikilink CPU user/system | Warm reindex | Event-loop max lag | Heap (rss/used) |
| ---: | ---: | ---: | --- | ---: | --- | ---: | ---: | --- |
| 1k | 33.6 ms | 1,392.8 ms | 1188 / 594 ms | 1,099.5 ms | 1125 / 157 ms | 185.2 ms | 530.4 ms | 174.6 / 22 MB |
| 10k | 3.5 ms | 10,906.7 ms | 11860 / 1422 ms | 10,432.8 ms | 10844 / 1672 ms | 1,717.9 ms | 4,191.9 ms | 312.6 / 90.6 MB |

Typing during the real 10k index (20 keystrokes while indexing, before completion): round-trip 3.5-10.5 ms, rAF keydown->frame 3.5-26.2 ms. The webview stayed responsive; the larger risk is the host's 4.2 s max event-loop stall in the synthetic run (resolve/save/parse bursts) and 73-76 s full-index CPU/IO on 10k notes, which supports deferring/index-yielding in P1. Real-host indexing is ~7x slower than the synthetic run (likely extension-host environment/FS/watcher overhead not isolated; residual).

### Heap per tab x1/x5/x10, retain ON vs OFF

`performance.memory` is per renderer process (all webview frames share it; readings repeat), so it is reported once, plus VS Code `app.getAppMetrics` per-process working sets. Single run per mode; 10 simple notes of ~10 KB each (40 paragraphs).

| Mode | Tabs | Editor frames alive | Renderer heap used | Tab process working set | Extension host working set |
| --- | ---: | ---: | ---: | ---: | ---: |
| retain ON | 1 | 1 | 24.9 MB | 809 MB (808,868 KB) | 306 MB |
| retain ON | 5 | 5 | 127.3 MB | 964 MB | 303 MB |
| retain ON | 10 | 10 | 233.9 MB | 1,339 MB | 300 MB |
| retain OFF | 1 | 1 | 24.9 MB | 803 MB | 300 MB |
| retain OFF | 5 | 1 | 98.0 MB | 954 MB | 301 MB |
| retain OFF | 10 | 1 | 184.1 MB | 1,161 MB | 237 MB |

Retain off keeps hidden webviews destroyed (1 frame at x10 instead of 10) and measured ~50 MB less renderer heap and ~145-178 MB less Tab working set at x10. Remaining growth with retain off is other VS Code model/tab state, not live webviews.

## Q5 - Eager-JS budget proposal

Proposed single gated number (G4): **6,000,000 bytes of eager JS**, decimal MB, enforced on release builds by `scripts/verify-build.js` using values from `scripts/lib/bundleBudgets.js`:

- Eager sum = `extension.js` + `webview.js` + `mermaid.min.js` while Mermaid is still unconditional. After P0 removes the tag, `mermaid.min.js` stays budgeted as an on-demand asset but leaves the eager sum. Lazy panels/chunks keep their existing per-bundle budgets.
- Current measured: 13,179,819 bytes (13.18 MB), over by 7,179,819 bytes.
- After P0 (Mermaid lazy + cache-bust + retain policy): 7,685,018 bytes (7.69 MB), still 1.69 MB over; staged ratchet proposed at <=7,700,000 bytes in P0.
- P1 target: extension Eager <=1.2 MB + webview 4.61 MB = 5.81 MB (under the 6,000,000 gate). Further webview trim (IronCalc 601 KB, form-js 357 KB, React 211 KB, barrel 327 KB, lowlight) adds headroom.
- Enforcement: `EAGER_JS_BUDGET = 6_000_000` in `scripts/lib/bundleBudgets.js`; `verify-build.js` computes the eager sum, prints measured vs budget and fails release builds over it; unit test for pass/fail and failure line. Hard gate switches on in P1 (after P0 ratchet) so P0 does not leave develop red; if owner prefers, soft-report during P0 and hard-fail from the P1 commit.

Recorded in [evidence/eager-js-budget.json](evidence/eager-js-budget.json).

## G1-G4 evidence and recommendations

1. **G1 - Mermaid lazy even with first-diagram flicker**: **recommend yes**. Evidence: 5,494,801 bytes (54.4%) removed from every plain tab; host-detected and relay-injected scripts render under the reused nonce with 0 CSP violations; only cost is first-diagram load (mitigate with fixed-size skeleton + prefetch on fence-language intent). Must make `mermaid.ts` init lazy first.
2. **G2 - retainContextWhenHidden off for Markdown**: **recommend yes for Markdown, with scroll/selection state + undo history persisted or an explicit accepted reset; keep retain for unsaved-transient editors**. Evidence: real hide/show shows content/dirty survive; scroll/selection restore works with the ~25-line state API prototype; undo is lost without history persistence. Drop read-mostly surfaces; keep PDF, drawing, spreadsheet/Sheets, modelers, OFK canvas/OFK file.
3. **G3 - D2 engine (+ Graphviz WASM)**: **recommend bundling D2 after P0/P1 if a download pack is rejected; prefer the download pack only if Marketplace/airgap/trust constraints are met; ship Graphviz WASM with the D2 engine work**. Evidence from assessment (no new D2 measurement): D2 ~+6 MB VSIX at ~5% usage, Graphviz WASM ~0.81 MB JS / ~0.61 MB gzip lazy host-side. This spike did not measure D2/Graphviz runtime; owner decides VSIX trade-off.
4. **G4 - eager-JS budget**: **recommend <=6,000,000 bytes total eager JS, gated in bundleBudgets/verify-build**; see Q5 for current/after-P0/P1 values and staging.

## Phase plan summary

- **Phase 1 P0**: Mermaid on-demand loader (+ lazy `mermaid.ts` init/skeleton), build-versioned asset token, retain policy implementation (Markdown state/undo, read-mostly drop, keep list), tests/E2E/gate.
- **Phase 2 P1**: host CJS side-bundle splits (DOCX export stack first, diagram renderers, LLM, tour/doctor/CLI) with thin stubs and first-use progress targeting extension <=1.2 MB; deferred idle indexing with cache/yield and 1k/10k measurement budgets; remove webview barrel side effects and lazy-load heavy features (emoji, IronCalc, form-js, React/settings, presentation/AI, lowlight trim); enforce the 6 MB eager gate.
- **Phase 3 P2**: VSIX prune/dedupe (OFK icon data, shared React chunk, single Mermaid engine, pdfjs assets, budgets for sheet-panel and every chunk), Graphviz WASM lazy host-side with D2 work, D2 G3 decision recorded in an ADR before implementation.

## Residuals and limits

- Single-run timings (activation, first-open, heap, cache-bust, Mermaid load) are observations on one Windows machine; 10k index and 1k index were run twice. No percentile statistics.
- Real-host 10k index (73-76 s) is much slower than the Node synthetic benchmark (10.9 s); cause not isolated (extension-host/node/FS/loading differences). Node benchmark uses synthetic notes and a non-git vault; real workspace had no git repo either.
- Heap measurements: `performance.memory` is per renderer process shared by webviews, not per tab; x1/x5/x10 each single run, no forced GC; Tab working set includes VS Code UI.
- Retain-off proof used temporary uncommitted prototypes; only Markdown was exercised live for hide/show, other editor/panel classifications come from code/comment inspection (not live hide/show). ProseMirror undo persistence was not prototyped; selection prototype had a 1-char boundary skew from synthetic DOM range. VS Code state API behavior on latest/older VS Code versions beyond 1.151.1 not tested.
- Cache-bust test measured request reuse/load time, not explicit V8 code-cache hit counters.
- Mermaid prototype tested Chrome via local HTTP, not inside a live VS Code webview; real-host Mermaid open measured only with today's eager build.
- D2/Graphviz/Vega-Lite/OFK/Excalidraw runtime first-render, VSIX install/update time, remote-SSH first open and per-engine cold/warm rendering (assessment benchmark items 5-6) were not measured in this spike.
- Uncommitted prototype patches were reverted; `dist/` was rebuilt to baseline release after measurements (dist is gitignored).

## Artifacts

- [spec.md](spec.md), [plan.md](plan.md), [tasks.md](tasks.md), [checklist.md](checklist.md), [cost.md](cost.md)
- [evidence/bundle-metafile-audit.json](evidence/bundle-metafile-audit.json), [evidence/eager-js-budget.json](evidence/eager-js-budget.json), [evidence/mermaid-prototype.json](evidence/mermaid-prototype.json), [evidence/retain-state-proof.json](evidence/retain-state-proof.json), [evidence/vscode-measurements.json](evidence/vscode-measurements.json), [evidence/index-benchmark.json](evidence/index-benchmark.json)
- Harness scripts: [evidence/harness/metafile-audit.cjs](evidence/harness/metafile-audit.cjs), [evidence/harness/mermaid-prototype.mjs](evidence/harness/mermaid-prototype.mjs), [evidence/harness/index-benchmark.ts](evidence/harness/index-benchmark.ts)

Constraints preserved: local commits `3e6bbb5`, `97a1002`, `c2e186e` remain; specs 232/233 untouched; no publish/release; no M8ven email/GitHub App/badge; model unchanged (OpenCode Go / DeepSeek V4.1 Flash 1214); no credential/env reads.
