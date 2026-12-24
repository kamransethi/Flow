# Implementation Plan: dmn-form-modelers

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-22
**Base**: the spec 196 modeler seam — verify its shape in
`harness/docs/RECIPES.md § Diagram modeler format (BPMN / DMN / Form)`.

## Approach

Four phases, each its own feature branch (`npm run feature:start -- <name>`),
each gated and merged independently, in order:

- **Phase A — contract generalization (behaviour-preserving).** Rename the
  `MODELER_*` content field `xml` → `content` everywhere. Mechanical, internal
  only, `flow-review` (touches `src/shared/`). Runs alone so a contract
  migration never mixes with a feature.
- **Phase B — DMN.** ADR 0031 + both dependencies installed; mockup frames;
  then DMN as a registration: descriptor + generator, package.json contributes,
  graph file type, the `src/webview/dmn-panel/` adapter (dmn-js `Modeler`, DRD <!-- lint-docs-ignore -->
  + decision tables) on the shared `ModelerPanel` core, the `dmnRenderer`
  embed card with the cached-SVG preview pipeline, syntax/skill docs, budgets,
  Jest + Playwright + E2E + acceptance.
- **Phase C — Forms.** The same registration shape with
  `@bpmn-io/form-js`: `src/webview/form-panel/` mounts the `FormEditor`; the <!-- lint-docs-ignore -->
  embed card renders the form **live** (form-js `Form` renderer, spreadsheet
  precedent: owns DOM, `disposePreview`, no SVG cache); export decision
  implemented or recorded; suites + acceptance.
- **Phase D — closeout.** Docs (recipe golden example, live-card idiom),
  harness feedback row, final gate + matched runs + release `verify-build`.

Reuse, do not invent: the whole spec 196 seam —
`src/editor/modelerPanel.ts` (`registerModelerTextEditor`,
`openModelerBlockPanel`, `buildModelerPanelHtml`),
`src/editor/handlers/modelerHandler.ts`,
`src/webview/components/ModelerPanel.tsx`, `src/webview/core/modelerPanel.ts`,
`src/webview/core/modelerPanelSync.ts` (`createChangeReporter`,
`loadModelerPreviewApi`), `src/webview/core/panelZoom.ts`,
`src/shared/payloads/modelerPayloads.ts`, the `flow-preview` comment codec in
`src/webview/extensions/bpmn.ts`, `rendererCard.ts` + `uiDomEmbedCard.ts`,
and `bpmnRenderer.ts` as the embed golden.

## Architecture and contracts

- **Descriptor-driven**: `dmn`/`form` entries in `src/shared/diagramFormats.json`
  carry the same `modeler` block shape BPMN has (engine, bundle, initGlobal,
  titleLabel, previewCodec, viewType, panelViewType). DMN previews via
  `previewCodec: "flowDmnPreview"`; Forms set no preview codec — the SVG
  offscreen pipeline is deliberately not used, the card renders live. If the
  generated registry types require a string codec, make absence explicit
  (optional field or a documented null) rather than a fake value.
- **Messages**: the `MODELER_*` family is unchanged except the Phase A rename
  (`content`); DMN and Forms add **no** new message types — the `format:
  DiagramFormatId` discriminator already carries them once the registry
  gains the ids. `lint:message-contracts` and `literal-message-type` stay
  green; Phase A runs `flow-review` before its gate.
- **Content forms**: DMN content is DMN 1.3 XML (imports/exports via dmn-js
  `Modeler`); Form content is a form-js JSON schema. Both stay opaque strings
  to the seam — only the adapters parse them.
- **Bundles**: per ADR 0008, one bundle per format (`dmn-panel.js`,
  `form-panel.js`), each a thin entry that imports the shared panel core and
  lazy-loads its engine, publishing its preview global in library mode
  (DMN only). New rows in `scripts/lib/bundleBudgets.js` follow the headroom
  policy: measured release size + ~10%, with a dated comment. The form-js
  renderer import for the live embed card lands in the main `webview.js` —
  re-measure that budget and raise it only as a deliberate reviewed edit.
- **Styling**: both engines' stock stylesheets load in the `widgets` cascade
  layer and are restyled to Flow tokens exactly the way `bpmn-dark.css`
  restyles bpmn-js (commented `!important` only where the vendor forces it).
- **IDs are permanent**: `flow.dmn`, `flow.form` view types and any
  `flow.editor.*` command ids never change once shipped (ADR 0017).

## Files and layers

| Phase | Areas | Test layer |
| --- | --- | --- |
| A | `src/shared/payloads/modelerPayloads.ts` + all senders/handlers/providers/tests | Jest contract tests; `lint:message-contracts`; `flow-review` |
| B | `docs/adr/0031-*.md`, `package.json` deps, `src/shared/diagramFormats.json` + registry, `package.json`/`package.nls.json` contributes, `src/features/activation/editors.ts`, `src/core/graph/graphFileTypes.ts`, `src/webview/dmn-panel/*` (new), `scripts/build-webview.js`, `knip.json`, `scripts/lib/bundleBudgets.js`, `src/webview/extensions/contentRenderers/dmnRenderer.ts` (new), `src/services/markdownSyntax/syntaxRegistry.ts` + skills | Jest (registry, handler, provider, renderer, sync); Playwright harness (panel + card); E2E `.dmn` open/edit/save; acceptance rows <!-- lint-docs-ignore --> |
| C | the same registration set for `form`, `src/webview/form-panel/*` (new), `src/webview/extensions/contentRenderers/formRenderer.ts` (new), export-fidelity decision in `src/features/documentSerializer/` | Jest (renderer live mount/dispose/error, sync); Playwright harness; E2E `.form` open/edit/save; acceptance rows <!-- lint-docs-ignore --> |
| D | `harness/docs/RECIPES.md`, `harness/docs/DESIGN.md`, `harness/docs/ABSTRACTIONS.md`, `harness/state/HARNESS-FEEDBACK.md` | `lint:docs`; `npm run gate` + matched full runs + release `npm run verify-build` | <!-- lint-docs-ignore -->

## Risks and out of scope

- **Payload size**: dmn-js with decision tables is heavy (BPMN's panel is
  budgeted at 951 KB); measure the release build before setting the budget
  and keep the engine lazy in the entry so library mode stays cheap.
- **Vendor CSS**: both engines ship opinionated styles; the `bpmn-dark.css`
  token pattern is proven but must be re-done per engine — budget real time
  for light and dark visual checks (`npm run test:visual`).
- **Live form card** puts form-js into `webview.js` (currently 8.8 MB of a
  9.8 MB budget): re-measure and raise deliberately with a comment if needed;
  alternatively lazy-load the renderer the way `previewLoader` loads panel
  bundles if the measurement forces it.
- **Form export fidelity** is a genuine unknown (rendered HTML in DOCX/PDF vs
  a schema block): decide in Phase C with a check, and record the decision —
  never silently drop the block.
- **Contract rename** (Phase A) touches `src/shared/`: mechanical, but the
  five-step contract and every BPMN suite must stay green; `flow-review`
  before the gate.
- **Out of scope**: DMN element links (ADR 0026 follow-up), form
  submissions/data, LM `flow_validate_diagram` coverage for the new formats,
  ModelerPanel redesign, new persistence/settings, pushes/CI.
