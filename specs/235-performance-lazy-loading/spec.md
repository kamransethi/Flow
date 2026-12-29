# Feature Specification: performance-lazy-loading

**Spec**: `235-performance-lazy-loading`
**Mockup**: `(manual)`
**Created**: 2026-12-28
**Status**: In validation - Phase 1 P0 implemented, reviewed and gate-passed 2026-12-28 (G1-G4 approved with G2 undo/redo history persistence); Phase 2 P1 and Phase 3 P2 remain planned
**Workflow**: spec-kit

## Sections

- Understanding
- Approaches considered
- Problem
- Spike evidence
- User scenarios
- Decision gates
- Requirements
- Clarifications
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: Cut Flow's eager JavaScript and retained webview memory without removing features: every plain Markdown tab currently loads 10.11 MB of JS (webview.js 4.61 MB + Mermaid 5.49 MB), the extension host is one 3.07 MB CJS bundle, and every webview uses `retainContextWhenHidden: true`. Land a Phase 0 evidence base, then Phase 1 P0 (Mermaid on demand, build-versioned asset cache-bust, retain policy), Phase 2 P1 (host side-bundle splits, deferred indexing, lazy webview features), and Phase 3 P2 (VSIX prune/dedupe, Graphviz WASM, D2 engine decision).
- **Scope**: Phase 0 spike only is done here: esbuild metafile audit of webview/extension host, Mermaid on-demand prototype plus `?v=Date.now()` cache-bust assessment, retainContextWhenHidden-off state-restore proof for the Markdown editor and a retain classification for every other editor/panel, real VS Code activation/first-open/indexing/tab-heap measurements, and an eager-JS budget proposal. No production code, dependency, message contract, schema or budget changes land in the spike. Phase 1-3 are planned with gates G1-G4 and are not implemented until the owner approves the plan.
- **Assumptions / exclusions**: Spec number 235 is provisional: 234 is reserved in discussion for the D2 hybrid engine and was deliberately skipped; 235 is the next free number after 233. Spec 232 (`specs/232-mcp-tool-hints`) and spec 233 (`specs/233-vega-lite`) are untouched, their cards were not answered, no implementation beyond the spike, no publish/release, no M8ven email/GitHub App/badge, no credential/env reads, no model/provider switch. Local commits `3e6bbb5`, `97a1002`, `c2e186e` and anything newer stay preserved on `develop`; this scaffold adds spec 235 artifacts only.
- **Confirmed paraphrase (Kamran, 2026-12-28 16:19 EST)**: "Approve performance spike, spec 235 first" against the 2026-12-28 performance/lazy-loading assessment. The brief asked for the spec scaffold plus Phase 0 evidence only, then stop at plan approval with spec folder/status, spike measurements, G1-G4 evidence and recommendations, commits and residuals.

## Approaches considered

- **Option A - Lazy-load at the point of use in VS Code's existing bundle shapes (chosen)**: remove the unconditional Mermaid script tag and inject on demand with the existing CSP nonce; version asset URLs by build; persist Markdown view state across webview disposal; split the CJS extension into on-demand side bundles using the already-proven OFK-engine / mermaid-parse pattern; remove barrel side-effect imports and inject deferred webview bundles. Reuses existing patterns and keeps CSP tight.
- **Option B - Switch the webview build to ESM + code splitting first**: would let esbuild split dynamic imports automatically, but the main editor has 371 dynamic-import sites currently inlined into one IIFE bundle and the host still loads CJS. Higher risk than P0 and not needed to remove the 5.49 MB Mermaid cost; keep as a fallback in P1 if IIFE host-injected lazy bundles are not enough.
- **Option C - Runtime feature-pack downloads (including D2/Graphviz/OFK data)**: technically possible (semantic model precedent), but Marketplace disclosure, signing/verification, offline fallback and cache invalidation make it a later decision; not now. WASM/data packs only after P0/P1.
- **Option D - Disable retainContextWhenHidden everywhere immediately**: rejected by spike evidence: it would drop in-memory unsaved edits/state in PDF annotations and other transient editors/panels, and it loses Markdown undo history unless history persistence is added.

## Problem

Flow's per-tab and activation costs are dominated by eager code and retained webviews, not by the minority diagram formats (D2 5%, Graphviz 5%, Vega-Lite 4% per the assessment). Spike measurements confirm the assessment's P0 ordering: a plain Markdown tab executes webview.js (4,610,766 bytes) plus mermaid.min.js (5,494,801 bytes) = 10,105,567 bytes of JS, the extension host ships one 3,074,252-byte CJS bundle with `@turbodocx/html-to-docx` alone at 1,276,496 bytes, and a real 10k-note vault full index runs 73-76 s while holding ~406-563 MB of extension-host working set. Dropping retain without state restoration also demonstrably loses scroll/selection/undo in the Markdown editor, so the fix needs explicit state persistence and an undo policy rather than a flag flip.

## Spike evidence

Full methodology, tables and limits: [spike-report.md](spike-report.md). Machine-readable evidence under [evidence/](evidence/): `bundle-metafile-audit.json`, `eager-js-budget.json`, `mermaid-prototype.json`, `retain-state-proof.json`, `vscode-measurements.json`, `index-benchmark.json`, plus the harness scripts in `evidence/harness/`.

- **Per-tab JS**: Mermaid on demand removes 5,494,801 bytes (54.4% of the 10,105,567-byte plain-tab JS) on plain notes: prototype loaded 4,610,766 bytes vs 10,105,567 before, with 0 CSP violations on before/after/relay pages. Reusing the page nonce for a dynamically injected Mermaid script worked (BPMN relay pattern). Current `webview.js` throws at load without Mermaid because `src/webview/extensions/mermaid.ts` calls `initializeMermaid()` at module top level; P0 must make that lazy.
- **Cache-bust**: stable `?v=<build>` URLs: second load requested no `webview.js`/`webview.css` from the server (213 ms vs 509 ms first load, single run); `?v=Date.now()` requested both assets again with new unique tokens on every load (492 ms, 483 ms).
- **Eager JS budget**: current eager JS = 13,179,819 bytes (extension 3,074,252 + webview 4,610,766 + Mermaid 5,494,801). Proposed single gated budget is 6,000,000 bytes: 7,685,018 bytes after P0 (Mermaid lazy), 5.81 MB at the P1 target (webview 4.61 + extension 1.2).
- **Metafile**: webview top packages are `@ironcalc/workbook` 601,322 (statically imported via the spreadsheet renderer), `react-dom` 211,115, `@codemirror/view` 202,231, `@bpmn-io/form-js-viewer` 194,565 + `@bpmn-io/form-js-editor` 162,852, `lowlight` 173,059, `re2js` 152,487; static barrel `src/webview/features/index.ts` uniquely carries 327,033 bytes (emoji-picker 41,855, inspector 198,090, etc.). Extension top packages: `@turbodocx/html-to-docx` 1,276,496, `@oozcitak/dom` 161,160, `entities` 77,665, `htmlparser2` 65,842, `js-yaml` 58,369, `flexsearch` 52,843, `xmlbuilder2` 52,785, `pako` 46,740, `sql.js` 43,877, `jszip` 43,791. The DOCX and export imports are already written as dynamic `import()` (`documentExport.ts`), but esbuild's CJS bundle inlines them.
- **Retain state proof (real VS Code)**: hide/show Markdown tab with retain ON preserved scroll 1400, selection `SELECTION_MARKER_PARAGRAPH`, dirty flag and undo (Ctrl+Z removed the edit). With retain OFF (webview destroyed, 1 editor frame): content and dirty state survived via TextDocument (disk stayed unchanged), but scroll reset to 0, selection was empty and undo did nothing. A temporary prototype persisting `{scrollY, anchor, head}` via `vscode.setState/getState` restored scroll 1400 and the selection positions after re-open (synthetic DOM-selection test showed a 1-char boundary skew); undo was still lost. Same-view undo baseline worked in every run. PDF, drawing, spreadsheet, modeler and OFK canvas editors have evidence of unsaved webview-owned state and stay retained; read-mostly panels/editors (Markdown, HTML outline, Office viewer, Settings, Graph Home/Home/Skills) can drop retain once state policy is implemented.
- **Activation/indexing/heap (real VS Code, single runs)**: Show Running Extensions activation 1434 ms (probe 1542 ms); activation log line to first Flow log 274 ms. Launch to editor ready: plain 5.66 s, mermaid 5.80 s, OFK 5.69 s (includes VS Code startup); block ready after editor ready: mermaid 4 ms, OFK 35 ms. 1k notes indexed 1001 files in 5,553 ms (180 files/s); 10k notes 10001 files in 73,148-75,603 ms (132-137 files/s); Node synthetic benchmark 1k KG 1,393 ms / wikilink 1,100 ms, 10k KG 10,907 ms / wikilink 10,433 ms; event-loop max lag 530 ms (1k) / 4,192 ms (10k). Typing during the real 10k index: round-trip 3.5-10.5 ms, rAF 3.5-26.2 ms across 20 keystrokes while indexing. Tab heap: retain ON renderer heap 24.9/127.3/233.9 MB at x1/x5/x10 (10 editor frames, Tab working set 809/964/1,339 MB); retain OFF 24.9/98/184.1 MB (1 editor frame, Tab working set 803/954/1,161 MB).

## User scenarios

- As a note author opening a plain Markdown file, I get the editor without loading or retaining 5.49 MB of Mermaid code, and my second tab reuses the same cached assets instead of re-downloading them.
- As a note author who adds a Mermaid fence or opens a linked `.mmd`, Mermaid loads on demand under the same strict CSP and the diagram renders; first diagram may show a fixed-size loading skeleton, then render.
- As a user with many notes open, hidden Markdown tabs do not keep full webviews alive; when I return to a tab, content, dirty state, scroll and selection are restored (and undo behaves per G2), while drawing/spreadsheet/modeler/PDF/OFK tabs keep their unsaved in-memory state.
- As a user opening a large vault, Flow registers commands/providers and lets the first editor become interactive before idle background indexing, with incremental cache reuse and typing staying responsive.
- As a maintainer, an over-budget eager JS bundle fails the release gate, and extension-host heavy features load only on first use with progress.
- As a user installing or updating, the VSIX stops paying for unused heavy assets first (prune/dedupe), then Graphviz/D2 decisions follow G3.

## Decision gates

Recommendations first; Phase 0 evidence supports each recommendation. **Owner decision (Kamran, 2026-12-28 17:38 EST): approved G1-G4 with one change - persist undo history before turning off retainContextWhenHidden for the Markdown editor (no silent undo reset).** Phase 1 P0 is approved to implement; Phase 2 P1 and Phase 3 P2 remain planned only.

1. **G1 - Mermaid on demand even if the first diagram flickers**: **Yes (recommended)**. Evidence: removes 5,494,801 bytes (54.4%) from every plain tab; CSP nonce reuse + on-demand injection worked with 0 violations; a fixed-size skeleton card and prefetch on fence-language intent hide first-diagram delay. Caveat: `mermaid.ts` currently calls `initializeMermaid()` at module load and must become lazy; until then removing the tag throws. If rejected: keep Mermaid eager and rely on P1/P2 for the 6 MB budget (it stays ~7.69 MB before webview trim).
2. **G2 - retainContextWhenHidden off for Markdown**: **Yes for Markdown only after scroll/selection persistence, with undo history persisted or an explicit accepted reset; keep retain for unsaved-transient editors (recommended)**. Evidence: Markdown content + dirty survive via TextDocument; scroll/selection restore works with the webview state API prototype; undo is lost on webview recreation unless history is persisted (same-view undo works). Drop retain for read-mostly panels/editors (HTML outline, Office viewer, Settings, Graph/HOME/Skills, etc.); keep it for drawing, spreadsheet/Sheets, modelers, PDF annotations, OFK canvas/OFK file until each gets a state proof. If rejected: keep retain on Markdown and still drop it for read-mostly panels; no undo risk.
3. **G3 - D2 engine (+ Graphviz WASM)**: **Bundle D2 after P0/P1 if feature-pack download is rejected; prefer a download pack only if Marketplace/airgap constraints are satisfied; Graphviz WASM goes with the D2 engine work (recommended)**. Evidence from assessment: D2 ~+6 MB VSIX at 5% usage, Graphviz WASM ~0.81 MB JS / ~0.61 MB gzip, zero runtime cost when lazy. No new D2/Graphviz measurement was taken in this spike; owner decides the VSIX trade-off.
4. **G4 - Eager-JS budget cap**: **Approve a single gated number of 6,000,000 bytes total eager JS (extension + webview + Mermaid while eager), enforced in `scripts/lib/bundleBudgets.js` / `scripts/verify-build.js` on release builds (recommended)**. Evidence: current 13,179,819 bytes; 7,685,018 after P0; 5.81 MB projected at P1 (extension <=1.2 MB + webview 4.61 MB). Practical staging: ratchet P0 to <=7,700,000 and turn the 6,000,000 hard gate on in P1; the single number stays 6,000,000. If rejected: keep per-bundle budgets only and track eager JS report-only.

## Requirements

- **FR-001**: Remove the unconditional `<script src=".../mermaid.min.js">` from `MarkdownEditorProvider.getHtmlForWebview` and load Mermaid only when the note contains a Mermaid fence/linked `.mmd` or the webview requests it (BPMN-style relay, reused page CSP nonce). Make `src/webview/extensions/mermaid.ts` initialization lazy so plain notes load without `globalThis.mermaid`; add a fixed-size skeleton/progress card and prefetch on fence intent; linked `.mmd`/viewer and note cards render through the same loader with error/retry states.
- **FR-002**: Replace the `?v=Date.now()` cache-bust token for `webview.js` and `webview.css` in `MarkdownEditorProvider` with a stable build-versioned token (extension version plus build date/content hash) that changes only when assets change, so Chromium can reuse cached resources/bytecode across tabs while releases invalidate correctly.
- **FR-003**: Implement the retain policy: drop `retainContextWhenHidden` for the Markdown editor only after persisting/restoring scroll, selection, and undo/redo history through the webview state API plus content/dirty through TextDocument (G2 owner change: undo history must be persisted before retain-off; no silent reset); drop retain for read-mostly panels/editors proven reconstructable (HTML outline, Office viewer, Settings, Graph/Home/Skills, etc.) and keep it for editors/panels with unsaved transient webview state (drawing, spreadsheet/Sheets, modelers, PDF annotations, OFK canvas/OFK file) until each has its own restore proof.
- **FR-004**: Phase 2 host code-splitting: extract heavy host-only features into CJS side bundles loaded on first use via `require()` (DOCX/HTML export stack dominated by `@turbodocx/html-to-docx`, diagram renderers/resvg, LLM providers, feature tour, doctor, CLI install), keeping commands, LM tools and custom editor contributions registered as thin stubs; add per-bundle budgets and presence checks; target eager `extension.js` <=1.2 MB.
- **FR-005**: Phase 2 deferred indexing: activation registers providers/commands and returns; schedule knowledge-graph and wikilink full indexing on idle after the first editor is ready, reuse incremental cache, cap concurrency and yield to typing; keep full reindex on explicit command; add measurable activation/index/typing-latency budgets and 1k/10k vault tests using the Phase 0 method.
- **FR-006**: Phase 2 webview trim/lazy loaders: remove static barrel side-effect imports in `src/webview/features/index.ts` in favor of a registry accepting lazy loaders; load `emoji-picker-element`, `@ironcalc/workbook` spreadsheet embed, `@bpmn-io/form-js` form-embed, settings overlay/React, presentation/AI/table/inspector features on first use via host-injected bundles or ESM splitting; trim `lowlight` common grammars; verify with the metafile audit and keep the chosen bundle strategy within budgets.
- **FR-007**: Add the eager-JS budget as one gated number: define `EAGER_JS_BUDGET` (proposed 6,000,000 bytes) in `scripts/lib/bundleBudgets.js`, sum the eager bundles (`extension.js`, `webview.js`, plus `mermaid.min.js` while still eager), enforce in `scripts/verify-build.js` on release builds with clear failure output, keep/update per-bundle budgets and report the measured value against the budget.
- **FR-008**: Phase 3 P2 after P0/P1 measurements: prune/dedupe VSIX weight (OFK icon data prune/compress, shared React chunk across panels, single Mermaid engine for webview and parse side-bundle, review pdfjs cmaps/fonts, ensure sheet-panel and every new chunk has a budget), evaluate Graphviz WASM as a lazy host-side engine, and put the D2 engine decision (bundled hybrid vs on-demand download pack vs CLI-only per G3) into an ADR before implementation.

## Clarifications

- Spec 235 is provisional; 234 is reserved for the D2 hybrid discussion and was not created. Renumber only if a later pack claims 235.
- Phase 0 measurements are single-run observations on the machine in the report; the 10k real-host index was run twice (73.1 s, 75.6 s). They are evidence, not service-level guarantees.
- The Mermaid prototype ran in system Chrome under a strict `webviewShell`-shaped CSP, not inside VS Code; the real-host Mermaid first-open was measured with the current eager build.
- The retain-off proof used temporary uncommitted source patches (retain flag false and a ~25-line state save/restore prototype) that were reverted before this scaffold committed; no production behaviour changed.
- Eager budget units are decimal MB (1 MB = 1,000,000 bytes) so 6,000,000 bytes is the gated value.
- Owner decisions G1-G4 approved 2026-12-28 17:38 EST: G1 Mermaid lazy yes; G2 retain-off Markdown yes **with undo/redo history persisted and restored** (spike evidence showed native undo is otherwise lost); G3 D2/Graphviz timing approved; G4 eager-JS budget with P0 <=7.7 MB ratchet toward the 6,000,000 B P1 hard gate. Phase 1 P0 is implemented (see [evidence/p0-verification.md](evidence/p0-verification.md)); P1/P2 remain blocked.

## Acceptance criteria

- **AC-001** (FR-001): E2E/Playwright tests prove a plain note tab requests/loads only webview.js (no Mermaid request, ~4.61 MB instead of ~10.11 MB), a Mermaid fence or linked `.mmd` loads and renders Mermaid under the strict CSP with the reused nonce and zero CSP violations, webview-requested relay injection works, and no top-level `initializeMermaid` undefined error occurs.
- **AC-002** (FR-002): Markdown editor HTML uses a stable build-versioned query token for webview.js/css across tabs in the same build and changes when version/build changes; no `Date.now()` cache-bust remains; tests cover the token helper and Playwright proves a second load reuses the cached asset without a network request.
- **AC-003** (FR-003): Real VS Code hide/show tests prove Markdown retain-off preserves content, dirty state (unsaved marker with disk unchanged), scroll, selection, and undo/redo history (undo and redo work after webview recreation, including before/after hidden tabs); provider-option tests assert read-mostly panels drop retain and drawing/spreadsheet/modeler/PDF/OFK surfaces keep retain; no editor loses unsaved state.
- **AC-004** (FR-004): Release build produces on-demand host side bundles for the extracted heavy features, main `extension.js` eager size is <=1.2 MB, commands/tools/editors still register as stubs, first-use load/progress/error tests pass, budgets and `verify-build.js` presence checks are added and green.
- **AC-005** (FR-005): Activation returns after registration without awaiting full index; indexing starts idle after the first editor is ready, reuses incremental cache, yields during typing, and full reindex is command-only; 1k/10k measurements record activation, index time/CPU, typing latency and memory within documented budgets.
- **AC-006** (FR-006): `src/webview/features/index.ts` has no eager side-effect barrel (registry supports lazy loaders); `emoji-picker-element`, `@ironcalc/workbook`, form-js, settings overlay/React, presentation/AI/table features load on demand; metafile audit shows the ranked reduction and `webview.js` plus new lazy chunk budgets pass.
- **AC-007** (FR-007): `EAGER_JS_BUDGET` is defined and enforced by `verify-build.js` on release builds summing eager bundles; unit tests cover pass/fail and failure output; current measured value, P0 value and P1 target are recorded in the report and the gate behavior matches the approved staging.
- **AC-008** (FR-008): Phase 3 work is implemented only after P0/P1 measurements: VSIX prune/dedupe deltas are measured, new chunks (including sheet-panel) have budgets/presence checks, Graphviz WASM has a lazy-load size/UX evaluation, and the D2 decision is recorded in an ADR before any engine code; docs/changelog updated and `npm run gate` green.

## Out of scope

- Any production implementation, dependency/schema/message-contract/budget change, or publish/release in this Phase 0 scaffold; all waits for owner plan approval.
- Spec 232/233 changes, answering their cards, spec 234 creation, D2/Graphviz/Vega-Lite implementation, runtime feature-pack implementation, M8ven email/GitHub App/badge, credential/env reads, model/provider changes.
- Replacing the entire webview build with ESM or adding new dependencies unless P1 evidence requires it; changing save fidelity or editor semantics.

## Testing

- Layer: `harness/docs/TESTING.md` - Jest unit/handler tests, Playwright browser/CSP tests, Playwright E2E in real VS Code, release-build `verify-build.js` checks, documentation tier for docs/ADR.
- Phase 1 P0: Playwright CSP/relay/Mermaid tests + E2E plain/Mermaid note resource checks (AC-001); unit/HTML token tests + Playwright cache reuse (AC-002); real VS Code retain hide/show + provider option tests (AC-003).
- Phase 2 P1: Jest build/budget/presence tests + bundle analysis + E2E first-use load progress (AC-004); Jest indexing/activation tests + 1k/10k benchmark harness (AC-005); Playwright lazy-feature tests + metafile budget checks (AC-006); unit test for eager budget gate and failure output (AC-007).
- Phase 3 P2: VSIX size/delta checks, budget tests for new chunks, Graphviz/D2 evaluation evidence and ADR (AC-008).
- Proof: each AC maps to focused tests; `flow-review` for shared/host/build changes; full `npm run gate` green before `Status: Implemented`. Spike evidence already in [spike-report.md](spike-report.md).

## Files

<!-- lint-docs-ignore-start -->

| Area | Files / areas | Role |
| --- | --- | --- |
| Phase 0 evidence | `specs/235-performance-lazy-loading/spike-report.md`, `evidence/*.json`, `evidence/harness/*` | measured evidence and reproducible spike harness |
| Mermaid + cache-bust | `src/editor/MarkdownEditorProvider.ts`, `src/webview/extensions/mermaid.ts`, `src/webview/features/mermaidToOfk.ts` (loader usage), build-version helper in `src/editor/` | remove unconditional Mermaid tag, lazy loader, stable asset token |
| Retain policy | `src/editor/MarkdownEditorProvider.ts`, `src/webview/editor.ts`, `src/editor/flowPanel.ts`, custom editor providers (`htmlOutlineEditor.ts`, `office/officeCustomEditor.ts`, `pdf/pdfCustomEditor.ts`, `xlsx/xlsxCustomEditor.ts`, `diagramCustomEditors.ts`, `modelerPanel.ts`, `diagramCliFileEditor.ts`, `ofkFileEditor.ts`, `openflowCanvasProvider.ts`), `src/features/home/flowHome.ts` | per-surface retain policy and Markdown state persistence/undo strategy |
| Host splits | `scripts/build-side-bundles.js`, `scripts/build-extension.js`, `src/features/documentExport.ts`, `src/features/diagramRenderer.ts`, LLM/doctor/tour/CLI modules, thin command/tool/editor registration | CJS on-demand side bundles and first-use progress |
| Deferred indexing | `src/extension.ts`, `src/features/activation/flow.ts`, `src/features/flow/flowInit.ts`, `src/features/flow/flowIndexer.ts`, `src/features/flow/flowIndexService.ts` | idle scheduling, incremental cache, caps, typing yield |
| Webview lazy features | `src/webview/features/index.ts`, `src/webview/core/featureRegistry.ts`, `src/webview/extensions/contentRenderers/*`, feature modules, `scripts/build-webview.js` | registry lazy loaders, host-injected feature bundles, trim lowlight |
| Budgets/gate | `scripts/lib/bundleBudgets.js`, `scripts/verify-build.js`, `scripts/build-webview.js`, `scripts/build-side-bundles.js` | eager-JS single number, per-bundle/new-chunk budgets, presence checks |
| Phase 3 / decisions | `docs/adr/` (new ADR via `npm run adr:new`), `CHANGELOG.md`, VSIX packaging/asset copies, Graphviz/D2 engine modules and side bundles | VSIX prune/dedupe, Graphviz WASM, D2 G3 decision |
| Tests | `src/__tests__/playwright/*`, `src/__tests__/e2e/*`, `src/__tests__/architecture/*`, `src/__tests__/editor/*`, `src/__tests__/features/*` | CSP/lazy/retain/index/budget tests |

<!-- lint-docs-ignore-end -->
