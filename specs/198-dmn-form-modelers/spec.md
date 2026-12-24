# Feature Specification: dmn-form-modelers

**Spec**: `198-dmn-form-modelers`
**Mockup**: `(manual)`
**Created**: 2026-12-22
**Status**: Implemented (2026-12-22)
**Workflow**: spec-kit

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

Spec 196 landed the generic modeler seam: a `modeler` descriptor block in
`src/shared/diagramFormats.json`, generic host plumbing
(`src/editor/modelerPanel.ts`, `src/editor/handlers/modelerHandler.ts`), a
shared panel core (`src/webview/components/ModelerPanel.tsx`,
`src/webview/core/modelerPanel.ts`, `src/webview/core/modelerPanelSync.ts`),
one typed `MODELER_*` message family
(`src/shared/payloads/modelerPayloads.ts`) and the recipe
`harness/docs/RECIPES.md § Diagram modeler format (BPMN / DMN / Form)`.
The owner confirmed five choices for this spec: engines are the bpmn-io family
(dmn-js + @bpmn-io/form-js); Forms ship as a **designer + live embed card**
(no submission data yet); naming is `.dmn` + ```dmn and `.form` + ```form;
clickable DMN element links (the ADR 0026 pattern) are deferred to a
follow-up; and DMN + Forms live in this one phased spec, each phase on its own
feature branch, with the implementing agent DeepSeek following these docs.

- **Goal**: DMN (DRD + decision tables) and Forms (schema designer + live
  rendered card) become registrations on the modeler seam — no copied host
  plumbing, no new per-format message types, the same panel chrome, embed
  cards, feedback and acceptance evidence as BPMN.
- **Scope**: Phase A generalizes the `MODELER_*` content field (`xml` →
  `content`); Phase B adds DMN end to end; Phase C adds Forms end to end;
  Phase D closes docs and verification. Two new dependencies, one ADR, two new
  panel bundles with byte budgets, graph file-type entries, fence/skill
  documentation, mockup frames and acceptance rows for both panels.
- **Assumptions / exclusions**: DMN is XML and reuses the SVG offscreen
  preview pipeline; Forms are JSON schemas and render live in the embed card
  (spreadsheet precedent) with **no** SVG preview cache; element links,
  submissions, and LM `flow_validate_diagram` coverage for the new formats
  are out of scope (see Out of scope).
- **Confirmed paraphrase**: build DMN and Forms on the spec 196 seam with the
  bpmn-io engines, designer + live card for Forms, `.dmn`/`.form` naming, one
  phased spec, links deferred.

## Approaches considered

- **Option 1: copy the BPMN panel per format.** Rejected: spec 196 exists
  precisely to make this a registration; copying re-creates the drift the
  audit removed.
- **Option 2: one combined modeler bundle that lazy-loads engines.** Rejected
  against ADR 0008 (one bundle per panel surface): dmn-js + form-js in one
  payload loads both engines for either surface; per-format bundles keep
  payloads separable and budgetable.
- **Chosen: two thin adapter bundles on the shared seam** (`dmn-panel.js`,
  `form-panel.js`), each carrying only its engine, importing the shared
  ModelerPanel core, registered from the descriptor. Phase A renames the
  message content field first so Forms never ride a field named `xml`.

## Problem

Flow has exactly one modeler surface (BPMN). The seam that was built for more
is untested by a second format: the `MODELER_*` payloads carry `xml: string`,
which is wrong for a Form schema (JSON) and would become a permanent lie in
the contract; the preview pipeline is SVG-only, which suits DMN (dmn-js
exports DRD SVG) but not Forms (form-js renders HTML, so the embed card needs
the spreadsheet's live-render pattern instead of a cached `flow-preview`
comment); and neither engine is a dependency yet — dmn-js and @bpmn-io/form-js
need ADRs, pins, bundle entries and byte budgets, plus `.dmn`/`.form` wiring
across package.json contributes, graph file types, fence descriptors, syntax
docs and skills, and the mandatory mockup/acceptance flow for two new panels.

## User scenarios

- As a process analyst, I want to author a DMN decision model (DRD plus
  decision tables) in a `.dmn` file or a note block, with the same chrome,
  undo/redo, zoom, dirty-state and Cancel/Apply behaviour as the BPMN panel.
- As a note author, I want a ```dmn block to show a cached DRD preview card
  with Copy/Export/Open-editor actions, exactly like a ```bpmn block.
- As a form author, I want to design a form schema in a panel (palette,
  drag/drop, properties) and save it as `.form` or embed it with ```form.
- As a reader, I want a ```form block in a note to render the actual form
  live, like an embedded spreadsheet, so I can read (and later fill) it.
- As the owner, I want DMN and Forms to cost two adapters, not two panel
  rewrites, and to leave the seam stronger (field rename, live-card pattern).

## Requirements

- **FR-001**: The `MODELER_*` payload content field is renamed `xml` → `content` across `src/shared/payloads/modelerPayloads.ts`, every sender/handler/provider call site and test — internal only, no behaviour change, `flow-review` before the gate (touches `src/shared/`).
- **FR-002**: ADR 0031 (`docs/adr/0031-*.md` via `adr:new`) records adopting dmn-js and @bpmn-io/form-js on the spec 196 modeler seam: why this family (same diagram-js/moddle API as bpmn-js, thin adapters), pinned versions, per-format bundles, bundle-size cost, and the rejected alternatives (copying panels; other engines). <!-- lint-docs-ignore -->
- **FR-003**: Mockup frames for the DMN panel, DMN embed card, Form panel and Form embed card exist under a `mockup:new` spec with frame manifest and required items filled, before production UI (the frames target the existing ModelerPanel chrome with the engine canvas swapped, not a new design).
- **FR-004**: DMN registers end to end: `diagramFormats.json` entry `dmn` (fence `dmn`, extensions `[".dmn"]`, descriptor linkedFormat `dmn`, output `svg`, previewSvgSelector `.dmn-block-svg-preview svg`, externalPreview `true`, modeler block with engine `dmn`, bundle `dmn-panel.js`, initGlobal `FLOW_DMN_INIT`, titleLabel `DMN decision`, previewCodec `flowDmnPreview`, viewType `flow.dmn`, panelViewType `flowDmn`); `npm run generate:diagram-registry` green; `package.json` contributes customEditor `flow.dmn` (selector `*.dmn`, displayName from `package.nls.json`), editor-association and git-viewer patterns mirrored from `.bpmn`; editorsActivator registers the provider; `src/core/graph/graphFileTypes.ts` maps `.dmn` read-for-links (never stored, ADR 0003).
- **FR-005**: The DMN panel adapter (`src/webview/dmn-panel/`) mounts dmn-js `Modeler` (DRD + decision-table editing) inside the shared `ModelerPanel` chrome with `modelerPanelSync` import/export/echo-skip, shared `panelZoom` in the shell slots, undo/redo, InlineError + Retry parity, a stub DMN XML, a `widgets`-layer dark stylesheet using tokens (the `bpmn-dark.css` pattern), a thin bundle entry that also publishes `flowDmnPreview` in library mode, entries in `scripts/build-webview.js` and `knip.json`, and byte-budget rows for `dmn-panel.js`/`dmn-panel.css` in `scripts/lib/bundleBudgets.js`. <!-- lint-docs-ignore -->
- **FR-006**: DMN embed + preview parity: `src/webview/extensions/contentRenderers/dmnRenderer.ts` (golden: `bpmnRenderer.ts`) reuses the `flow-preview` comment codec, offers Copy/Export/Open-editor with the shared wording, has a distinct error branch, and the offscreen DRD SVG preview flows through `MODELER_PREVIEW_REQUEST`/`MODELER_RENDER_PREVIEW`/`MODELER_PREVIEW_GENERATED` for format `dmn`; export fidelity captures the DMN SVG asset for PDF/DOCX like BPMN (`LINKED_DIAGRAM_FORMATS` gains `dmn`); `SYNTAX_FEATURES` gains a `dmn` entry and `npm run generate:skills` updates `skills/flow-markdown` and `.opencode/skills/flow-markdown`. <!-- lint-docs-ignore -->
- **FR-007**: DMN verification: Jest for descriptor/registry parity, host provider and block handler, adapter sync and renderer; a Playwright harness spec for the panel (import error, edit, Apply to note, file-mode dirty); an E2E `.dmn` open/edit/save spec; the mockup frames' acceptance rows completed with `npm run acceptance:verify`.
- **FR-008**: Form registers end to end (mirroring the DMN registration): `diagramFormats.json` entry `form` (fence `form`, extensions `[".form"]`, descriptor linkedFormat `form`, output `svg`, `viewer: false`, previewSvgSelector `null`, externalPreview `false`, modeler block with engine `form`, bundle `form-panel.js`, initGlobal `FLOW_FORM_INIT`, titleLabel `Form`, previewCodec `null` (no SVG pipeline), viewType `flow.form`, panelViewType `flowForm`); generator green; `package.json`/nls/associations mirrored; activation registers the provider; `.form` maps read-for-links in graphFileTypes.
- **FR-009**: The Form panel adapter (`src/webview/form-panel/`) mounts the @bpmn-io/form-js `FormEditor` inside the shared `ModelerPanel` chrome: schema JSON as the panel content, a stub schema, the form palette and properties panel working, dark CSS in the `widgets` layer with tokens, bundle entry + `knip.json` + budget rows, and the same sync/error/Retry parity as the DMN adapter. <!-- lint-docs-ignore -->
- **FR-010**: The Form embed card renders the form **live** in the note with the form-js `Form` renderer (the spreadsheet-embed precedent: owns its DOM, disposes via `disposePreview`, no `flow-preview` cache and no offscreen SVG round trip), with Copy/Export/Open-editor actions, a distinct error branch, and a decision + check for PDF/DOCX export (rendered HTML vs schema block) recorded in the serializer notes; `SYNTAX_FEATURES` gains a `form` entry and skills regenerate.
- **FR-011**: Form verification: Jest (renderer live-card mount/dispose/error, provider, handler, registry parity), a Playwright harness spec (card renders and disposes across edits; panel edit → Apply to note), an E2E `.form` open/edit/save spec, and completed acceptance rows via `npm run acceptance:verify`.
- **FR-012**: Docs close out: the RECIPES modeler recipe cites the DMN adapter as its second golden example and notes the forms live-card variant; `harness/docs/ABSTRACTIONS.md` registry rows and `harness/docs/DESIGN.md` component notes stay current; one row lands in `harness/state/HARNESS-FEEDBACK.md`; spec status advances only with every task checked. <!-- lint-docs-ignore -->
- **FR-013**: Final verification on `develop`: `npm run gate` green plus matched `npm run test:playwright`, `npm run test:visual` and `npm run test:e2e` for the touched surfaces, a `npm run verify-build` release check confirming the new bundle budgets, and both Windows and macOS validated for the new custom editors.

## Clarifications

- Phase A runs first and alone: renaming while adding DMN in one change would
  mix a contract migration with a feature.
- `previewCodec: null` for Forms is a deliberate descriptor shape: the
  offscreen preview pipeline is SVG-only by design; Forms use the live-card
  path. If the generator's types require a string, use an explicit absent
  marker and a comment, not a fake codec.
- The DMN element-links follow-up will reuse ADR 0026's pattern with a DMN
  moddle descriptor once this spec is validated; do not pre-wire it.
- `flow.bpmn`, `flow.dmn`, `flow.form` view types and `flow.editor.<id>`
  command ids, once shipped, never change (ADR 0017).

## Acceptance criteria

- **AC-001** (FR-001): `rg "xml:" src/shared/payloads/modelerPayloads.ts` finds no content field named `xml`; all `MODELER_*` Jest suites and `lint:message-contracts` green after the rename; `flow-review` artifact exists in the owning spec folder.
- **AC-002** (FR-002): `docs/adr/0031-*.md` exists with valid front matter, the README index and TSV catalog are regenerated (`lint:adr-catalog` green), and the ADR names both engines, versions, bundle cost and rejected alternatives. <!-- lint-docs-ignore -->
- **AC-003** (FR-003): the `mockup:new` spec folder exists with a frame manifest listing the DMN panel, DMN card, Form panel and Form card frames, every required item filled, and `npm run acceptance:verify` green on its checklist.
- **AC-004** (FR-004): `npm run generate:diagram-registry` and `lint:diagram-registry` green; `flow.dmn` opens a `.dmn` file from the Explorer (E2E); `.dmn` appears in the same package.json contribute sites as `.bpmn` (customEditors, associations, git-viewer pattern, open-with default list) verified by a Jest registry-parity test; graph `graphFileTypes` maps `.dmn`.
- **AC-005** (FR-005): the DMN panel opens in file and block modes with ModelerPanel chrome, shared zoom in the shell slots, DRD navigation and decision-table editing reachable, an import error shows InlineError with Retry, and `npm run verify-build` passes with the new `dmn-panel.js`/`css` budget rows.
- **AC-006** (FR-006): a ```dmn block renders the cached-SVG card with Copy/Export/Open-editor, a failed import renders the error branch (Jest), the offscreen preview round trip produces a DRD SVG (Jest + Playwright), PDF/DOCX export captures the DMN asset, and `skills/flow-markdown` documents the ```dmn fence (`npm run generate:skills` green, `lint:docs` green).
- **AC-007** (FR-007): DMN Jest, Playwright harness and E2E suites exist and pass; the mockup acceptance rows for the DMN frames are complete (screenshot + surface hashes recorded).
- **AC-008** (FR-008): `flow.form` opens a `.form` file (E2E); generator, parity test, associations and graph mapping all green, mirroring AC-004.
- **AC-009** (FR-009): the Form panel edits a schema with the form-js palette/properties, Apply-to-note and file-mode dirty state work, errors carry Retry, and the release build passes the new `form-panel` budgets.
- **AC-010** (FR-010): a ```form block renders a live form (Playwright asserts visible fields), disposing cleanly on re-render (Jest `disposePreview` test); the export decision for PDF/DOCX is implemented or recorded with its check; skills document the ```form fence.
- **AC-011** (FR-011): Form Jest, Playwright harness and E2E suites pass; the Form frames' acceptance rows are complete.
- **AC-012** (FR-012): `lint:docs` green with the recipe/abstractions/design updates; the HARNESS-FEEDBACK row exists; spec status only advances when all tasks are checked.
- **AC-013** (FR-013): `npm run gate` green on the final HEAD plus the matched Playwright/visual/E2E runs and the release `npm run verify-build`, recorded in the final task line.

## Out of scope

- Clickable Flow links on DMN elements (ADR 0026 pattern): a follow-up once
  the DMN panel is validated.
- Form submissions/filled data and any data sidecar: Forms render for reading
  only in this pass.
- LM tool coverage: `flow_validate_diagram`/`flow_find_issues` for `dmn`/`form`
  stay mermaid/ofk/d2/dot-only; engine-based DMN linting is a follow-up.
- The Graph panel's 2d/3d internals, Settings/Skills/Home exclusions, and any
  redesign of the ModelerPanel chrome (the new panels converge on it).
- New persistence, settings, CI, pushes.

## Testing

Layer selection follows `harness/docs/TESTING.md § Which layer verifies your change?`:

- Contract rename + descriptor/registry (FR-001, FR-004, FR-008): Layer 1 Jest —
  `modelerPayloads` contract tests, registry parity tests
  (`src/__tests__/shared/diagramRegistry.test.ts` pattern),
  `modelerHandler.test.ts`, `src/__tests__/editor/diagramCustomEditors.test.ts`.
- Panel adapters (FR-005, FR-006, FR-009, FR-010): Layer 1 Jest for adapter
  sync/renderers (golden: `bpmnPanel.test.tsx`, `bpmnLinks.test.ts`), then
  Layer 2 Playwright harness specs for both panels and both embed cards, plus
  `npm run test:visual` for the new CSS.
- Custom editors (FR-004, FR-007, FR-008, FR-011): Layer 3 E2E open/edit/save
  for `.dmn` and `.form` (Windows and macOS per
  `AGENTS.md § Gate — before you say it's done`).
- Contract-touching phases run `flow-review` (FR-001 touches `src/shared/`);
  every phase runs `npm run gate`; the last phase adds the matched full runs
  and the release `npm run verify-build`.

## Files

Representative targets (full lists live in tasks.md):

| File | Role |
| --- | --- |
| `src/shared/payloads/modelerPayloads.ts` | Content-field rename (FR-001) |
| `src/shared/diagramFormats.json` + generated registry | `dmn` and `form` entries with modeler blocks (FR-004, FR-008) |
| `package.json`, `package.nls.json` | dmn-js/@bpmn-io/form-js deps, `flow.dmn`/`flow.form` customEditors, associations (FR-004, FR-008) |
| `src/core/graph/graphFileTypes.ts` | `.dmn`/`.form` read-for-links (FR-004, FR-008) |
| `src/webview/dmn-panel/*` (new), `src/webview/form-panel/*` (new) | Engine adapters on the shared ModelerPanel core (FR-005, FR-009) <!-- lint-docs-ignore --> |
| `scripts/build-webview.js`, `knip.json`, `scripts/lib/bundleBudgets.js` | New bundle entries + budgets (FR-005, FR-009) |
| `src/webview/extensions/contentRenderers/dmnRenderer.ts`, `src/webview/extensions/contentRenderers/formRenderer.ts` (new) | Embed cards: cached SVG for DMN, live render for Forms (FR-006, FR-010) <!-- lint-docs-ignore --> |
| `src/webview/extensions/form.ts`, `src/webview/extensions/formEmbed.css` (new) | Form schema stub/parser and live-card Flow token mapping (FR-010) |
| `src/features/documentSerializer/extensions/linkedContent/serialize.ts`, `src/webview/utils/exportContent.ts` | PDF/DOCX form export decision: schema code block, not a diagram asset (FR-010) |
| `src/webview/components/ModelerPanel.tsx` | Failed-import guard: no Apply, file reporter or save before a successful import (FR-009) |
| `src/services/markdownSyntax/syntaxRegistry.ts` + `npm run generate:skills` | ```dmn and ```form syntax entries (FR-006, FR-010) |
| `docs/adr/0031-*.md` (new, via `adr:new`) | Engine adoption decision (FR-002) <!-- lint-docs-ignore --> |
| `harness/docs/RECIPES.md`, `harness/docs/DESIGN.md`, `harness/docs/ABSTRACTIONS.md` | Golden examples, live-card idiom, registry rows (FR-012) |
