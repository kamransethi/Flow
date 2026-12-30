# Implementation Plan: surface-consistency

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-30

## Approach

- **Menu dedupe**: add a folded-only overflow mode (`foldedOnlyMenu`) to the shared measured-overflow controller/PanelShell DOM builder. The diagram file viewer opts in: the trigger is visible only when an item is folded/compacted or auxiliary entries exist, and the menu only includes folded/compacted items. Keep other panels on spec 249's behavior.
- **Primary action**: move the PPTX Present primary treatment (blue `--color-accent-solid`, white `--color-fg-on-accent`, semibold weight, shared `--font-sans`, shared icon size) into shared button tokens/classes; remove the one-off office-present primary override. Use shared `createButton(variant: "primary")` with shared icons for Edit source (CLI file viewer + diagram viewer) and Apply to note (diagram viewer + inline card). Convert React `Dialog` action buttons to the shared `Button` component. Audit remaining primary/secondary/danger buttons for raw `.btn`/`.btn-*` or misplaced variants and migrate the user-facing ones (icon picker, toolbar readouts that duplicate shared button chrome where applicable, unsaved bars).
- **Destructive pattern**: add danger-soft/border tokens; style `.ui-button-danger`/`.ui-icon-button-danger` with red text + red icon + danger-subtle background + danger border and a stronger hover tint. Add a shared danger icon default for destructive confirm/action buttons where callers do not pass one (remove/delete/discard/revert). Fix `ui-button-ghost` overrides on danger actions and React/DOM UnsavedBar drift. Keep solid red reserved for destructive confirmation. Update DESIGN.md and regenerate DESIGN-TOKENS.md.
- **OFK viewer rebuild**: extract the preview-first viewer shell/mount from `src/webview/cli-diagram-panel/index.ts` into `src/webview/cli-diagram-panel/mountDiagramFileViewer.ts` with a small render-adapter interface. CLI entry supplies Mermaid/CLI adapters; `src/webview/features/ofkFileEditor.ts` supplies the OFK adapter (host render, sanitized inline SVG, view picker, structured problems) and reuses the same shell, zoom/fit, Edit source toggle, status/error card, CSS and document messages. Share the host HTML builder and document-sync helper between `diagramCliFileEditor.ts` and `ofkFileEditor.ts`; keep the `flow.ofk` view type. Remove legacy `.ofk-file-*` split-pane CSS and split-pane layout; update OFK tests/E2E for preview-first + Edit source.
- **Evidence**: extend Playwright harness specs with capture tests gated by `FLOW_ACCEPTANCE_CAPTURE=1` for `.mmd` viewer, `.ofk` viewer, diagram viewer Apply to note, dialog actions and gallery button rows in light/dark and narrow/wide; view every PNG; update visual baselines for the gallery; capture/gate on Windows; re-verify affected historical acceptance rows.

## Architecture and contracts

- No new message types or settings: the shared viewer uses existing `CLI_DIAGRAM_DOCUMENT_*` for file document sync and existing `OFK_RENDER`/`OFK_RENDERED` for OFK rendering; keep `flow.ofk` and `flow.cliDiagram` view types and activation events unchanged.
- `PanelShell`/`createPanelShell` gain an optional `foldedOnlyMenu` flag passed to `attachPanelOverflow`; pure planning logic stays in `shared/overflow/tieredModel.ts`; DOM/React twins keep parity.
- Button changes stay in `shared/tokens/components.css`, `shared/ui/button.css`, `uiButtonModel.ts`, React `Button`/`IconButton`, DOM `uiDomButtons.ts`, and shared icon helper; `npm run generate:design-tokens` updates the generated doc table.
- OFK viewer modules stay in existing layers: `webview/cli-diagram-panel/` (shared viewer shell/DNA), `webview/features/ofkFileEditor.ts` (entry/adapter), `editor/ofkFileEditor.ts` + `editor/diagramCliFileEditor.ts` (host providers sharing helper). No new top-level `src/` directory.

## Files and layers

- Shared UI: `src/webview/shared/tokens/components.css`, `src/webview/shared/ui/button.css`, `src/webview/shared/ui/menu.css`, `src/webview/components/{Button,Dialog}.tsx`, `src/webview/core/{uiDomButtons,uiDomPanels,dialogForm,agentReviewBar,panelOverflow}.ts` — Jest parity/token tests + Playwright gallery/dialog.
- Viewers: `src/webview/cli-diagram-panel/index.ts`, `src/webview/cli-diagram-panel/mountDiagramFileViewer.ts` (new), `src/webview/cli-diagram-panel/cli-diagram-panel.css`, `src/webview/features/ofkFileEditor.ts`, `src/editor/{diagramCliFileEditor,ofkFileEditor}.ts`, `src/webview/diagram-viewer-panel/diagramViewerApp.ts`, `src/webview/extensions/textDiagramCard.ts`, `src/webview/extensions/ofk.css` — Jest + Playwright harness + E2E.
- Button audit call sites: `src/webview/diagram-viewer-panel/diagramViewerApp.ts`, `src/webview/extensions/textDiagramCard.ts`, `src/webview/core/agentReviewBar.ts`, `src/webview/features/reviewTab.ts`, `src/webview/skills-panel/*`, `src/webview/utils/iconPicker.ts`, `src/webview/office-panel/officeChrome.ts`, `src/webview/office-panel/office-panel.css`, and any stale `.btn` user-facing control found by the audit — Jest + Playwright.
- Evidence and docs: `src/__tests__/playwright/*.spec.ts`, `src/__tests__/playwright/harness/*`, `src/__tests__/e2e/ofk-file-editor.spec.ts`, `src/__tests__/e2e/40-feature-tour.spec.ts`, `specs/260-surface-consistency/*`, `harness/docs/DESIGN.md`, `harness/docs/DESIGN-TOKENS.md` (generated), `CHANGELOG.md`, handoff/feedback fragments, affected acceptance evidence.

## Risks and out of scope

- Shared button token/style changes affect existing acceptance hashes and win32/darwin visual gallery baselines; re-verify affected acceptance rows and update win32 baselines, recording darwin baseline status honestly.
- Changing `.ofk` to preview-first changes the E2E flow and harness selectors; update all tests and docs that reference `.ofk-file-*`.
- Do not change OFK canvas, OFK block rendering, or the OFK Apply-to-note behavior owned by the OFK lane; only the shared primary styling is touched where files overlap.
- Launch held, no publish/release/version bump; finish waits for the OFK lane result and alert/docs/HARNESS ordering; no `.env` reads or commits.
