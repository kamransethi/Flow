# Implementation Plan: ux-surface-consistency

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-21
**Evidence**: [audit.md](audit.md) (audit-time `file:line`, re-verify with `rg`)

## Approach

Five phases, each its own feature branch (`npm run feature:start -- <name>`),
each gated and merged independently. Order is mandatory: the host seam (Phase 1)
is behaviour-preserving and removes the duplication every later phase builds
on; chrome convergence (Phase 2) and feedback parity (Phase 3) then edit small
surfaces instead of scaffolding; the modeler seam (Phase 4) lands on the
already-deduplicated host; docs and lint guardrails (Phase 5) describe and
freeze the seams. BPMN is the only engine migrated; DMN/Forms are future
registrations, not part of this plan.

Reuse, do not invent: `src/editor/webviewShell.ts` (extend, don't wrap),
`PanelShell`/`createPanelShell`, `src/webview/core/uiDomPanels.ts`,
`InlineError`/`PanelStatus`, `src/webview/extensions/contentRenderers/rendererCard.ts`
+ `src/webview/core/uiDomEmbedCard.ts`, `DialogSystem`, `confirmModal`,
`flashSuccess`, `postTypedMessage`/`postToWebview`,
`registerPanelSaveCancelDispatcher`, the `ContentRenderer` registry and
`src/shared/diagramFormats.json` + `npm run generate:diagram-registry`.

New modules stay in existing layers: host helpers in `src/editor/`, shared
webview models in `src/webview/core/` (no new top-level directories). No new
dependency, no persistence, no settings.

## Architecture and contracts

- **Host panel seam**: `src/editor/flowPanel.ts` (new) <!-- lint-docs-ignore -->
  owns panel options, `registerFlowPanel`, `handleFlowChromeMessage` and the
  shared `OPEN_EXTERNAL_LINK`/`OPEN_FILE_LINK` routing; call sites pass view
  type, title, column, init and message callbacks. `src/editor/webviewShell.ts`
  gains `init: { global, data }` and an asset-list option so every builder
  loses its `asUri` loop and hand-escaped init script; per-surface CSP deltas
  remain the only builder input. The xlsx init-escape and `formAction` defects
  are fixed here (security/trust boundary: scripts and CSP).
- **Message types**: `MODELER_*` family with a `format` discriminator replaces
  the per-format BPMN panel/document types, via the five-step contract in
  `harness/docs/ABSTRACTIONS.md § The message contract` (add type + payload map
  + handler + typed sender + tests). `lint:message-contracts` and
  `literal-message-type` stay green; this touches `src/shared/`, so
  `flow-review` runs before the gate (AGENTS.md routing).
- **Format descriptor**: `src/shared/diagramFormats.json` gains modeler
  descriptor fields (bundle, init global, title label, engine adapter id);
  regenerate with `npm run generate:diagram-registry` and keep
  `lint:diagram-registry` green. The BPMN view type `flow.bpmn` and command
  ids never change (ADR 0017).
- **Modeler core**: engine-generic panel code (mount/theme, file/block sync,
  Apply/Cancel chrome, offscreen preview, disabledReason idiom) moves to
  `src/webview/core/modelerPanel.ts` + `src/webview/core/modelerPanelSync.ts` <!-- lint-docs-ignore -->
  (both new); `bpmn-panel/` keeps the bpmn-js adapter (editor controls, context
  menus, links moddle, resize, dark CSS) and a thin bundle entry. Per-format
  bundles stay (ADR 0008).
- **Guardrails**: `lint-architecture.js` rules ban raw `createWebviewPanel`
  and raw init injection outside the helpers; `webviewSurfaceChrome.test.ts`
  requires the shared shell marker for the Office entry.

## Files and layers

| Phase | Areas | Test layer |
| --- | --- | --- |
| 1 | `src/editor/flowPanel.ts` (new), `src/editor/webviewShell.ts`, the 13 panel-open sites + 15 HTML builders in audit.md § 1-2, `ofkHandler.ts`/`ofkFileEditor.ts` | Jest: `webviewShell.test.ts`, per-handler suites, new helper tests; E2E smoke for the xlsx init fix | <!-- lint-docs-ignore -->
| 2 | `src/webview/core/panelZoom.ts` + `src/webview/core/panelFindBar.ts` (new, promoted from `src/webview/pdf-panel/zoomModel.ts`), `officeChrome.ts`, `pdfViewerApp.ts`, `BpmnToolbar.tsx`/`BpmnApp.tsx`, `cli-diagram-panel/index.ts` | Playwright harness + `npm run test:visual`; Office acceptance rows re-verified | <!-- lint-docs-ignore -->
| 3 | `spreadsheet-panel/`, `xlsxCustomEditor.ts`, pdf/office/html-outline/drawing/ofk/cli error paths, `contentRenderers/*`, `editorStatusbar.ts` | Jest renderers + E2E xlsx dirty/save + Playwright error cases |
| 4 | `src/webview/core/modelerPanel.ts` + `src/webview/core/modelerPanelSync.ts` (new), `src/webview/bpmn-panel/*` slimmed, `src/shared/messageTypes.ts`, `src/shared/diagramFormats.json` + generated registry, host provider/handler | Jest + Playwright BPMN suites, E2E `.bpmn` open/save, `flow-review`, `lint:diagram-registry` | <!-- lint-docs-ignore -->
| 5 | `editor.ts`, `aiExplainPanel.ts`, `editorViewApi.ts`, raw-send sites, harness docs, `lint-architecture.js`, `webviewSurfaceChrome.test.ts` | Jest, `lint:docs`/`lint:arch`, `npm run gate` + matched full runs |

Rows 1, 2 and 4 name files this plan creates; audit.md § 1-3 names the existing sites. Future files created by this plan — `flowPanel.ts`, `panelZoom.ts`, `panelFindBar.ts`, `modelerPanel.ts`, `modelerPanelSync.ts` — do not exist yet by design. <!-- lint-docs-ignore -->

## Risks and out of scope

- **Blast radius**: 15 surfaces and their suites. Mitigation: phase-per-branch,
  behaviour-preserving first phase, matched test runs per phase, no phase
  proceeds on a red gate.
- **CSP/theming regressions** from the init/asset builder: covered by
  `webviewShell.test.ts` assertions and E2E opens for every migrated surface;
  CSP deltas stay explicit per builder.
- **Message migration** (Phase 4) breaks internal contracts if half-done: one
  change, all BPMN suites updated, `flow-review` before the gate.
- **Visible convergence** (Office shell, BPMN zoom slots, spreadsheet title)
  must match the existing shared chrome; if a task needs new layout beyond
  slot placement, `npm run mockup:new` comes first
  (`harness/docs/ACCEPTANCE.md § The rule`).
- **Out of scope**: DMN/Forms engines and dependencies; visual redesign; Graph
  dark exception and Settings/Skills/Home exclusions; audit.md § 10 items; new
  persistence/settings; pushes/CI.
