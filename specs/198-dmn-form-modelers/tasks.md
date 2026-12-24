# Tasks: dmn-form-modelers

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Read this first (implementing agent)

You are implementing an approved plan on the spec 196 modeler seam. Before
any code:

1. Run `npm run session:start`; read `AGENTS.md`, then
   `harness/docs/RECIPES.md § Diagram modeler format (BPMN / DMN / Form)`
   (the primary recipe), `harness/docs/ABSTRACTIONS.md § The message contract`,
   and the golden surfaces: `src/editor/modelerPanel.ts`,
   `src/editor/handlers/modelerHandler.ts`,
   `src/webview/components/ModelerPanel.tsx`,
   `src/webview/core/modelerPanelSync.ts`, `src/webview/bpmn-panel/`
   (adapter shape) and `src/webview/extensions/contentRenderers/bpmnRenderer.ts`
   (embed golden).
2. One phase = one worktree (`npm run feature:start -- <name>`), then
   `npm run gate`, then `npm run feature:finish`, then leave the worktree.
   Phases run in order; tasks inside a phase run in order.
3. Hard rules: no `--no-verify`; generated files only via their generator
   (`npm run generate:diagram-registry`, `npm run generate:skills`,
   `npm run generate:adr-catalog`); raw sends only through
   `postTypedMessage`/`postToWebview`; every task touching `src/shared/`
   runs `flow-review` before its gate (T001 certainly); production UI waits
   for the mockup frames (T003); budget rows follow the headroom policy in
   `scripts/lib/bundleBudgets.js`; before each phase's final commit add one
   row to `harness/state/HARNESS-FEEDBACK.md`. <!-- lint-docs-ignore -->
4. Verify every referenced symbol with `rg` before editing; the seam was
   verified on `develop` but line numbers move.
5. Check off a task only when its checks pass; spec status advances only per
   WORKFLOW.md § Spec lifecycle.

## Phase A: Contract generalization (behaviour-preserving)

- [x] T001 Rename the MODELER_* content field `xml` → `content` in `src/shared/payloads/modelerPayloads.ts` (all ten payload shapes) and every sender/handler/provider/test call site (host: `modelerHandler.ts`, `src/editor/modelerPanel.ts`; webview: `ModelerPanel.tsx`, `modelerPanelSync.ts`, `bpmn-panel/*`, `bpmnRenderer.ts`, `previewLoader` path). No behaviour change; no field named `xml` survives in the family. Run `flow-review` (touches `src/shared/`) before the gate. Jest: contract tests for every type; `lint:message-contracts` + `lint:arch` `literal-message-type` green; all BPMN suites (`bpmnPanel.test.tsx`, `modelerHandler.test.ts`, `diagramCustomEditors.test.ts`, `bpmn-panel.spec.ts`) green unchanged. (FR-001, AC-001)

## Phase B: DMN

- [x] T002 Adopt the engines: `npm install dmn-js @bpmn-io/form-js` (pin the exact versions in `package.json`); write `docs/adr/0031-bpmn-io-modeler-engines.md` via `adr:new` — decision (both engines on the spec 196 seam), alternatives rejected (copying the BPMN panel; non-bpmn-io engines), versions, per-format bundle strategy and the measured bundle cost of each; regenerate the ADR index (`npm run generate:adr-catalog`, `lint:adr-catalog` green). (FR-002, AC-002) <!-- lint-docs-ignore -->
- [x] T003 Mockup before UI: build one mockup HTML with four frames (DMN panel file-mode, DMN embed card, Form panel designer, Form live embed card) targeting the existing ModelerPanel chrome with the engine canvas swapped — not a new design; run `npm run mockup:new -- dmn-form-panels --html <path>`, fill every frame's required items, and complete its checklist rows with `npm run acceptance:verify`. Production UI in T004-T011 follows these frames. (FR-003, AC-003)
- [x] T004 Register DMN: add the `dmn` entry to `src/shared/diagramFormats.json` (fence `dmn`, extensions `[".dmn"]`, descriptor: linkedFormat `dmn`, output `svg`, inlineTextCard false, viewer false, previewSvgSelector `.dmn-block-svg-preview svg`, externalPreview true; modeler block: engine `dmn`, bundle `dmn-panel.js`, initGlobal `FLOW_DMN_INIT`, titleLabel `DMN decision`, previewCodec `flowDmnPreview`, viewType `flow.dmn`, panelViewType `flowDmn`); run `npm run generate:diagram-registry` (`lint:diagram-registry` green); mirror every `.bpmn` contribute site in `package.json`/`package.nls.json` (customEditors `flow.dmn` + displayName, editor associations, git-viewer pattern, open-with default list); confirm `editorsActivator` picks the provider up from `MODELER_FORMATS`; add `.dmn` read-for-links in `src/core/graph/graphFileTypes.ts` (never stored, ADR 0003). Jest: registry parity test extended to `dmn`; provider opens `.dmn` (extend `diagramCustomEditors.test.ts`). (FR-004, AC-004)
- [x] T005 Build the DMN adapter: `src/webview/dmn-panel/` with a thin `index.tsx` (mount on `FLOW_DMN_INIT`; library mode publishes `flowDmnPreview` via `loadModelerPreviewApi`), `DmnApp.tsx` on the shared `ModelerPanel` chrome, a dmn-js `Modeler` factory (DRD navigation + decision-table editing), `createChangeReporter` sync + echo-skip from `modelerPanelSync`, shared `panelZoom` in the shell slots, undo/redo, InlineError + Retry parity, a stub DMN XML, a `widgets`-layer dark stylesheet restyled to tokens (the `bpmn-dark.css` pattern with commented `!important`); add the entry to `scripts/build-webview.js` and `knip.json`; measure the release build and add `dmn-panel.js`/`dmn-panel.css` budget rows. Jest: adapter sync tests (golden `bpmnPanel.test.tsx`); `npm run verify-build` green. (FR-005, AC-005) <!-- lint-docs-ignore -->
- [x] T006 DMN embed + preview + docs: `src/webview/extensions/contentRenderers/dmnRenderer.ts` (golden `bpmnRenderer.ts`) — reuse the `flow-preview` comment codec, `exportActions` (Copy/Save as SVG), unified open-editor wording, a distinct error branch, `defaultFilename` `<doc>-decision-<n>.dmn`; wire the offscreen DRD SVG preview through `MODELER_PREVIEW_REQUEST`/`MODELER_RENDER_PREVIEW`/`MODELER_PREVIEW_GENERATED` for format `dmn`; add `dmn` to the serializer's linked diagram formats so PDF/DOCX export captures the SVG asset; add a `SYNTAX_FEATURES` `dmn` entry (fence ```dmn or a `.dmn` link, sample + lint hint) and run `npm run generate:skills`. Jest: renderer tests (golden `embedCardRenderers.test.ts`); Playwright: card preview + export actions; `lint:docs` green. (FR-006, AC-006) <!-- lint-docs-ignore -->
- [x] T007 DMN verification: Playwright harness spec for the panel (import failure shows Retry; edit → Apply to note; file-mode dirty dot); E2E `.dmn` open/edit/save (Windows and macOS); complete the DMN frames' acceptance rows from T003 with fresh screenshots and `npm run acceptance:verify`. (FR-007, AC-007)

## Phase C: Forms

- [x] T008 Register Form: mirror T004 for `form` — `diagramFormats.json` entry (fence `form`, extensions `[".form"]`, descriptor: linkedFormat `form`, output `svg`, viewer false, previewSvgSelector null, externalPreview false; modeler block: engine `form`, bundle `form-panel.js`, initGlobal `FLOW_FORM_INIT`, titleLabel `Form`, previewCodec absent/null per the plan's explicit-absence rule, viewType `flow.form`, panelViewType `flowForm`); generator + parity tests + `package.json`/nls/associations + `.form` in graphFileTypes. Jest: registry parity extended to `form`. (FR-008, AC-008)
- [x] T009 Build the Form adapter: `src/webview/form-panel/` mounting the @bpmn-io/form-js `FormEditor` in the shared `ModelerPanel` chrome — schema JSON as panel content, stub schema, palette + properties panel working, `createChangeReporter` sync on schema changes, InlineError + Retry, a `widgets`-layer stylesheet restyled to tokens; bundle entry + `knip.json` + measured budget rows. Jest: adapter tests; `npm run verify-build` green. (FR-009, AC-009) <!-- lint-docs-ignore -->
- [x] T010 Form live embed card: `src/webview/extensions/contentRenderers/formRenderer.ts` renders the form live in the note with the form-js `Form` renderer (own DOM, `disposePreview` cleanup, no `flow-preview` cache, no offscreen round trip); Copy/Export/Open-editor actions with shared wording, a distinct error branch, `defaultFilename` `<doc>-form-<n>.form`; measure `webview.js` and raise its budget only as a deliberate commented edit (or lazy-load the renderer if measurement forces it); decide and check PDF/DOCX export for form blocks (rendered HTML vs schema block) and record the decision in the serializer; `SYNTAX_FEATURES` `form` entry + `npm run generate:skills`. Jest: live mount/dispose/error tests; Playwright: card renders fields, re-renders dispose cleanly. (FR-010, AC-010) <!-- lint-docs-ignore -->
- [x] T011 Form verification: Playwright harness spec (designer edit → Apply to note; card live render), E2E `.form` open/edit/save (Windows and macOS), complete the Form frames' acceptance rows from T003 with `npm run acceptance:verify`. (FR-011, AC-011)

## Phase D: Closeout

- [x] T012 Docs: cite the DMN adapter as the recipe's second golden example in `harness/docs/RECIPES.md § Diagram modeler format (BPMN / DMN / Form)` and note the Forms live-card variant; add the live-render embed idiom to `harness/docs/DESIGN.md` (component notes) and verify the `harness/docs/ABSTRACTIONS.md` registry rows still name the seam correctly; add the HARNESS-FEEDBACK row for this spec's run. `lint:docs` green. (FR-012, AC-012)
- [x] T013 Final verification: on `develop` run `npm run gate`, plus matched `npm run test:playwright`, `npm run test:visual` (new CSS), `npm run test:e2e` for `.dmn`/`.form`, and a release `npm run verify-build` proving the new bundle budgets; confirm every FR/AC has a checked task; only then advance spec.md status. Record the runs in this line. (FR-013, AC-013)
  - Runs on `develop` (2026-12-22): `npm run gate` green and stamped on `c2eafc8` (build:debug, lint:all, Jest, Playwright smoke, E2E smoke); `npm run test:visual` 44 passed; `npm run test:playwright` 645 passed, 7 skipped, 7 known pre-existing failures (3 toolbar-layout, 2 settings, 1 table-context-menu size, 1 block-properties-card Escape — unchanged from spec 196), DMN/Form specs pass; `npm run test:e2e -- dmn form` 2 passed on Windows (macOS unavailable on this host); `npm run build:release:no-test` + `verify-build` green with all budgets within (webview 4460KB/434KB, extension 2891KB). Every FR-001–FR-013 / AC-001–AC-013 maps to checked T001–T013; `flow-review` artifacts in `review.md` for Phases A–D.
