# Feature Specification: ux-surface-consistency

**Spec**: `196-ux-surface-consistency`
**Mockup**: `(manual)`
**Created**: 2026-12-21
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

The owner asked for a thorough UX-consistency check across every Flow surface
(Markdown editor and its embeds, PDF, Office, Spreadsheet, HTML outline, BPMN,
Excalidraw, D2/DOT, diagram viewer, OFK, Settings, Skills, Home, Graph) and a
complete spec/plan/task set that a different implementing agent (DeepSeek) can
follow without further conversation context. Four read-only audit passes
produced the evidence inventory in [audit.md](audit.md); this spec turns that
inventory into an ordered refactor program.

- **Goal**: one shared assembly layer for panel surfaces — a host panel-open
  helper, a shared HTML/init builder, one link-routing path, shared zoom and
  find modules, and a generic modeler seam — plus feedback/state parity on
  every surface, so panels stop drifting and a future format (DMN, Forms) is a
  registration, not a copy-paste.
- **Scope**: host seam deduplication (13 panel-open sites, 15 HTML builders),
  visible chrome convergence (Office shell, zoom/fit slot adoption, shared
  find bar), feedback parity (Retry everywhere, spreadsheet dirty/save), embed
  card parity inside the Markdown editor, a generic modeler core with BPMN as
  the first adapter, then docs, recipes and lint guardrails.
- **Assumptions / exclusions**: no new dependency (dmn-js/form-js are NOT
  added; the modeler seam only prepares for them); DMN and Forms themselves are
  out of scope; visible changes converge on the existing shared chrome rather
  than a new design, and any task that introduces genuinely new layout must
  run `npm run mockup:new` first (`harness/docs/ACCEPTANCE.md § The rule`).
- **Confirmed paraphrase**: audit all surfaces, then write the spec, plan and a
  detailed ordered task list for another agent to implement; the auditing
  session changes no production code.

## Approaches considered

- **Option 1: surface-by-surface spot fixes.** Rejected: patches the symptoms
  while leaving the assembly duplication that causes the drift.
- **Option 2: one big-bang panel framework rewrite.** Rejected: 15 surfaces and
  their Playwright/E2E suites in a single change is unreviewable and ungateable.
- **Chosen: phased extraction.** Host seam first (behaviour-preserving, no
  visible change), chrome and controls second, feedback/state parity third,
  modeler seam fourth, docs and lint guardrails last. Each phase is a feature
  branch that gates on its own and merges independently.

## Problem

The visual system is shared and enforced (tokens, `ui-*` components,
`PanelShell`, dialogs, the rules in sections 7-8 of `harness/docs/DESIGN.md`),
but the **assembly layer** is not: every surface hand-writes the same host
plumbing, so behaviour drifts surface by surface. audit.md § 1-2 shows the
panel-open/options/chrome/init scaffolding repeated 10-13× across handlers and
providers; § 3-6 list the user-visible consequences, including real defects:
the spreadsheet panel injects unescaped CSV into its init script (`</script>`
in a CSV breaks the panel) and omits `formAction: 'none'`; standalone `.xlsx`
editing never reports dirty state so closing the tab silently discards unsaved
edits; five surfaces show dead-end errors with no Retry; the status bar's
diagram counter ignores most embed formats; the OFK file editor renders raw
error strings; Drawing's Apply can double-send. BPMN additionally owns ~10
per-format message types whose save/cancel/changed/update shapes repeat across
Drawing/CLI/OFK — exactly what a DMN or Forms panel would copy-paste next.

## User scenarios

- As a writer, I want every embed card in a note (Mermaid, OFK, D2, DOT, BPMN,
  Excalidraw, spreadsheet, drawio) to offer the same header actions, empty,
  loading and error states, so I never wonder where "export" went.
- As a diagram viewer, I want zoom, fit and export in the same header slots on
  the BPMN panel, the D2/DOT preview and the read-only viewer, not in three
  different places.
- As a spreadsheet user, I want a failed engine load to show an error with
  Retry, and closing a standalone `.xlsx` tab with unsaved edits to respect
  VS Code's dirty/save flow instead of discarding silently.
- As a user of any panel, I want every fatal error to carry a Retry or a next
  step, in the same wording and components on every surface.
- As the owner, I want adding DMN and Forms later to be a registration against
  a shared modeler seam, not a fourth copy of the BPMN wiring.

## Requirements

- **FR-001**: One host helper opens every Flow webview panel: panel options
  (`enableScripts`, `localResourceRoots`, `retainContextWhenHidden`),
  `registerFlowPanel`, and `handleFlowChromeMessage` wiring live in it; every
  site listed in audit.md § 1 uses it and no new hand-written options remain.
- **FR-002**: `webviewHtml` (src/editor/webviewShell.ts) gains the dist-asset
  URI loop and a `<`-escaped `window.FLOW_*_INIT` injection; every HTML builder
  delegates to it. The spreadsheet init escaping defect and its missing
  `formAction: "'none'"` are fixed by this change.
- **FR-003**: `OPEN_EXTERNAL_LINK` / `OPEN_FILE_LINK` routing exists once
  (shared by the panel dispatcher and every file editor), and the Skills
  panel's `SKILLS_OPEN_URL` https-gate routes through the same validation.
- **FR-004**: The OFK file editor uses the OFK render path from
  `ofkHandler.ts` instead of its re-implementation, and the no-op router
  registrations in `ofkHandler.ts` are removed.
- **FR-005**: One shared zoom module (labels, menu entries, shortcuts,
  `formatZoom`) serves PDF, Office, the BPMN panel and the CLI preview; BPMN's
  second toolbar row moves into the PanelShell zoom/fit slots; the CLI preview
  gains zoom/fit slots.
- **FR-006**: One find-bar builder serves the PDF and Office panels (same
  labels, focus handling and close behaviour as today's PDF find popover).
- **FR-007**: The Office panel's shell is built with `createPanelShell` (slots
  preserve today's titlebar/ribbon/present behaviour) instead of its hand-built
  titlebar/ribbon/status chrome.
- **FR-008**: Spreadsheet parity package: engine-load failure shows
  `InlineError` with Retry (no infinite "Loading spreadsheet engine…");
  standalone file mode reports dirty state so VS Code owns save/revert and
  prompts on close; import failure shows a shared-chrome error page with Retry;
  save success uses `flashSuccess`; the panel title is a derived label plus
  muted file name, not a raw path.
- **FR-009**: Every fatal error on PDF, Office, HTML outline, Drawing
  (ErrorBoundary), the OFK file editor and the CLI panel carries a Retry or a
  concrete next step; the CLI "Unknown diagram format" status becomes an
  `InlineError`; the PDF external-link confirm uses `confirmModal`.
- **FR-010**: Embed card parity: the linked OFK card gains export actions; the
  BPMN card gains an error branch and fixes its label casing; open-editor
  tooltips come from one helper so wording is uniform; repurposed Retry labels
  are corrected; the status-bar diagram counter counts every `.ui-embed-card`
  root and its click does something useful with wording that says what and why;
  drawio's card-vs-exclusion is decided and recorded.
- **FR-011**: A generic modeler panel core (mount/theme init, file/block
  document sync, Apply/Cancel chrome, offscreen preview loader, toolbar
  `disabledReason` idiom) is extracted from the engine-generic BPMN files
  listed in audit.md § 7, with BPMN reduced to an engine adapter plus its
  engine-specific modules.
- **FR-012**: A `MODELER_*` message family with a `format` discriminator
  replaces the per-format BPMN panel/document types, following the five-step
  message contract; BPMN migrates in one change with its Jest and Playwright
  suites updated and green.
- **FR-013**: The modeler host registration is one file-editor provider and
  one block-panel handler parameterized by a format descriptor derived from
  `src/shared/diagramFormats.json` (via `npm run generate:diagram-registry`),
  with the BPMN view type `flow.bpmn` unchanged.
- **FR-014**: Raw `postMessage` sites listed in audit.md § 6 route through
  `postTypedMessage` / `postToWebview`; the dead zoom-level readout sync is
  deleted; the AI Explain panel renders with `marked()` + `.md-prose` and
  reuses the embed-card's swap-icon feedback instead of `flashDone`.
- **FR-015**: DESIGN.md gains the assembly rules (panel-open helper, init
  builder, zoom/find modules, modeler seam); ABSTRACTIONS.md gains the
  corresponding registry and "Before you build X, use Y" rows; RECIPES.md's
  "Webview panel or custom editor" recipe is rewritten around the helpers and
  a new "Diagram modeler format" recipe documents adding BPMN/DMN/Form panels.
- **FR-016**: Lint guardrails prevent regression: a new raw
  `createWebviewPanel` outside the helper fails, a raw init-script injection
  outside `webviewShell.ts` fails, and `webviewSurfaceChrome.test.ts` requires
  the shared shell marker for the Office entry.
- **FR-017**: Each phase's visible changes are covered by matched evidence:
  `npm run test:visual` for UI, Playwright harness specs for panels, E2E for
  custom-editor dirty/save, and re-verified acceptance rows where a surface has
  existing ones (Word/PPT rows in specs/181-visual-uplift/acceptance/).
- **FR-018**: The whole program ends with `npm run gate` green on `develop`
  (plus the matched Playwright/E2E/visual runs from
  `AGENTS.md § Gate — before you say it's done`) and this spec's tasks checked
  before its status moves past In progress.

## Clarifications

- Line numbers in audit.md and tasks.md are audit-time (`develop` @ `2c4a29a`);
  the implementing agent re-verifies each with `rg` before editing.
- The modeler message migration (FR-012) is internal only: no alias period,
  BPMN's suites are updated in the same change.
- Drawio (FR-010) defaults to documenting its exclusion (it is an
  external-app format with an image node) unless the owner asks for a full
  embed card.
- The Graph panel's dark exception, and the Settings/Skills/Home exclusions
  from the shared status bar, are settled (sections 7 and 8.6 of
  `harness/docs/DESIGN.md`) and stay.

## Acceptance criteria

- **AC-001** (FR-001): `rg "createWebviewPanel|vscode.window.createWebviewPanel"` finds hits only inside the new helper (plus tests); a Jest test covers the helper's options/registration/chrome wiring; existing handler/provider Jest suites stay green.
- **AC-002** (FR-002): `src/__tests__/editor/webviewShell.test.ts` asserts init escaping (`</script>` survives) and `formAction` handling for all migrated builders; no builder contains a hand-rolled `JSON.stringify(...)` init injection; the spreadsheet panel opens in E2E/Playwright with a CSV containing `</script>`.
- **AC-003** (FR-003): `OPEN_EXTERNAL_LINK`/`OPEN_FILE_LINK` handling is imported from one module by every panel/editor host; a Jest test proves the Skills URL path validates through the shared handler.
- **AC-004** (FR-004): `src/webview/features/ofkFileEditor.ts` contains no render re-implementation (delegates to the handler path); the no-op registrations are gone; OFK Jest suites stay green.
- **AC-005** (FR-005): one zoom module file is imported by the PDF, Office, BPMN and CLI surfaces; Playwright harness specs assert zoom controls in the PanelShell slots on BPMN and CLI; no duplicated `formatZoom` remains (`rg`).
- **AC-006** (FR-006): one find-bar builder is imported by PDF and Office; Playwright specs for both panels assert find labels and focus-return behaviour.
- **AC-007** (FR-007): the Office entry renders through `createPanelShell` (asserted by `webviewSurfaceChrome.test.ts` marker and an Office Playwright spec); Present mode, find and page status keep working in the same spec run.
- **AC-008** (FR-008): a Playwright/Jest case shows engine failure → `InlineError` with Retry; an E2E case shows a dirty standalone `.xlsx` tab prompting on close and saving via ⌘S; `rg` finds no `buildErrorHtml` hand-rolled page and no `setStatusBarMessage("$(check)` in the xlsx provider.
- **AC-009** (FR-009): Jest/Playwright cases assert a Retry/next-step action on each listed error state (PDF open, Office open, HTML outline, Drawing boundary, OFK render, CLI unknown format); `pdfCustomEditor.ts` uses `confirmModal`.
- **AC-010** (FR-010): embed-card Jest cases cover the OFK export actions, the BPMN error branch, uniform tooltip wording and the corrected Retry labels; `editorStatusbar` Jest asserts the counter counts every embed format; the drawio decision is recorded in DESIGN.md.
- **AC-011** (FR-011): the engine-generic modules live outside `bpmn-panel/` and are imported by it; BPMN Playwright + Jest suites (`bpmnPanel.test.tsx`, `bpmnLinks.test.ts`, `src/__tests__/editor/diagramCustomEditors.test.ts`) stay green with no behaviour change.
- **AC-012** (FR-012): `lint:message-contracts` and `lint:arch` `literal-message-type` stay green; no `BPMN_PANEL_*`/`BPMN_DOCUMENT_*` types remain outside the `MODELER_*` family; handler + sender Jest tests exist for each new type.
- **AC-013** (FR-013): `flow.bpmn` still opens `.bpmn` files (E2E); the provider/handler files contain no BPMN-specific scaffolding beyond the descriptor; `lint:diagram-registry` is green after the descriptor change.
- **AC-014** (FR-014): `lint:arch` raw-post-message baseline entries for the listed files are removed (shrunk, not grown); no zoom-level readout sync remains in `src`; the AI Explain panel renders prose through the shared `.md-prose` path.
- **AC-015** (FR-015): `lint:docs` is green; DESIGN.md, ABSTRACTIONS.md and RECIPES.md contain the new sections and every section pointer in them resolves.
- **AC-016** (FR-016): the new lint rules fail a deliberately-introduced violation in a scratch check and pass on the real tree; `npm run lint:arch` is green.
- **AC-017** (FR-017): each visible phase shows a green matched run recorded in tasks.md (visual for UI, Playwright harness for panels, E2E for custom editors, `npm run acceptance:verify` for re-verified acceptance rows).
- **AC-018** (FR-018): `npm run gate` green on the final HEAD; every FR/AC has a checked task; the spec status only advances when all tasks are checked.

## Out of scope

- Adding DMN or Forms themselves (new engines, dependencies, fences): the
  modeler seam only prepares the ground; a follow-up spec adds them as
  registrations.
- Any visual redesign or new design language: convergence targets the existing
  shared chrome and tokens.
- The Graph panel's dark/own-tokens exception, its 2d/3d internals beyond the
  two minor findings in audit.md § 8, and the Settings/Skills/Home exclusions.
- Settings-side quick prompts UI, `MarkdownFileLinkNode` routing, and the
  not-checked items in audit.md § 10.
- New persistence, settings or dependencies; CI; pushes (owner runs local).

## Testing

Layer selection follows `harness/docs/TESTING.md § Which layer verifies your change?`:

- Host helpers (FR-001, FR-002, FR-003, FR-013): Layer 1 Jest —
  `src/__tests__/editor/webviewShell.test.ts`, the per-handler suites
  (`bpmnHandler.test.ts`, `excalidrawHandler.test.ts`, <!-- lint-docs-ignore -->
  `spreadsheetHandler.test.ts`, `diagramViewerHandler.test.ts`,
  `settingsPanelLifecycle.test.ts`, `graphPanelHost.test.ts`,
  `skillsLibraryPanel.test.ts`) and new focused tests for the helpers.
- Panel chrome/controls (FR-005, FR-006, FR-007, FR-011): Layer 2 Playwright
  harness plus `npm run test:visual` for touched CSS/markup.
- Custom-editor dirty/save and CSP behaviour (FR-002, FR-008, FR-013):
  Layer 3 E2E (extend the existing open/save specs; Windows and macOS per
  `AGENTS.md § Gate — before you say it's done`).
- Architecture guardrails (FR-012, FR-016): `lint:message-contracts`,
  `lint:arch`, `webviewSurfaceChrome.test.ts`.
- Every phase: `npm run gate`; the final phase additionally runs the matched
  full Playwright/E2E per `AGENTS.md § Gate — before you say it's done` and
  `flow-review` (FR-012 touches `src/shared/messageTypes.ts`, a mandatory
  review trigger).

## Files

Representative targets (full lists live in tasks.md and audit.md):

| File | Role |
| --- | --- |
| `src/editor/webviewShell.ts` | Gains the shared asset-loop + escaped-init injection (FR-002) |
| `src/editor/flowPanel.ts` (new) | Host panel-open helper: options, registerFlowPanel, chrome+link wiring (FR-001, FR-003) | <!-- lint-docs-ignore -->
| `src/editor/handlers/bpmnHandler.ts` <!-- lint-docs-ignore -->, `src/editor/handlers/excalidrawHandler.ts`, `src/editor/handlers/spreadsheetHandler.ts`, `src/editor/diagramCustomEditors.ts`, `src/editor/pdf/pdfCustomEditor.ts`, `src/editor/office/officeCustomEditor.ts`, `src/editor/xlsx/xlsxCustomEditor.ts`, `src/editor/ofkFileEditor.ts`, `src/editor/htmlOutlineEditor.ts`, `src/editor/diagramCliFileEditor.ts`, `src/editor/diagramViewerPanel.ts`, `src/editor/SettingsPanel.ts`, `src/features/flow/graphPanel.ts`, `src/features/skillsLibraryPanel.ts`, `src/features/home/flowHomeHtml.ts` | Migrate onto the helpers (FR-001..FR-003) |
| `src/webview/core/panelZoom.ts`, `src/webview/core/panelFindBar.ts` (new) | Shared zoom and find chrome (FR-005, FR-006) | <!-- lint-docs-ignore -->
| `src/webview/office-panel/officeChrome.ts` | Rebuilt on `createPanelShell` (FR-007) |
| `src/webview/spreadsheet-panel/useIronCalcModel.ts`, `src/webview/spreadsheet-panel/SpreadsheetApp.tsx`, `src/editor/xlsx/xlsxCustomEditor.ts` | Spreadsheet parity package (FR-008) |
| `src/webview/pdf-panel/pdfViewerApp.ts`, `src/webview/office-panel/officeViewerApp.ts`, `src/webview/html-outline-panel/HtmlOutlineApp.tsx`, `src/webview/excalidraw-panel/ExcalidrawApp.tsx`, `src/webview/cli-diagram-panel/index.ts`, `src/webview/features/ofkFileEditor.ts` | Error/Retry parity (FR-009) |
| `src/webview/extensions/contentRenderers/ofkRenderer.ts`, `src/webview/extensions/contentRenderers/bpmnRenderer.ts`, `src/webview/chrome/editorStatusbar.ts` | Embed card parity (FR-010) |
| `src/webview/core/modelerPanel.ts` + `src/webview/core/modelerPanelSync.ts` (new), `src/webview/bpmn-panel/*` | Modeler core + BPMN adapter (FR-011) | <!-- lint-docs-ignore -->
| `src/shared/messageTypes.ts`, `src/shared/diagramFormats.json`, `src/editor/handlers/index.ts` | MODELER_* family + descriptor-driven registration (FR-012, FR-013) |
| `src/webview/editor.ts`, `src/webview/extensions/aiExplainPanel.ts`, `src/webview/core/editorViewApi.ts` | Messaging hygiene + dead code (FR-014) |
| `harness/docs/DESIGN.md`, `harness/docs/ABSTRACTIONS.md`, `harness/docs/RECIPES.md`, `harness/checks/lint-architecture.js`, `src/__tests__/architecture/webviewSurfaceChrome.test.ts` | Docs and guardrails (FR-015, FR-016) |
