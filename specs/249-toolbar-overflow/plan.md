# Implementation Plan: toolbar-overflow

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-29

## Approach

1. Extract the ribbon planner into `src/webview/shared/overflow/rankedModel.ts`, keep `src/webview/toolbar/overflowModel.ts` as a re-export shim with byte-equivalent behaviour and existing tests green; add the pure tiered planner in `src/webview/shared/overflow/tieredModel.ts` with the amended ladder order (labels → fold decorative/secondary → compact essential units → fold standard → fold essential last resort) and the explicit non-duplicate filename truncate/drop step documented and tested.
2. Add `src/webview/core/panelOverflow.ts`: inert probe measurement, cached natural/icon/compact widths, `ResizeObserver` + rAF planning, 8px hysteresis, mutation/font/theme/resize re-measure, single `⋯` trigger with folded groups + auxiliary section, focus preservation and aria state.
3. Update `PanelShell` DOM (`uiDomPanels.ts`) and React (`PanelShell.tsx`) twins to render declared item wrappers, share the controller, adopt the title contract (`fileNameRestatesTitle`), and keep legacy slot callers working.
4. Update `src/webview/shared/ui/panel.css`: title shrink, rigid groups, overflow wrappers, probe, override-layer icon-only/compact/hidden state, page input floor.
5. Convert Wave 1 surfaces with tiered item declarations; remove Office duplicate Fit and PDF wrap patch.
6. Add pure planner/title/architecture Jest tests and the Playwright geometry matrix + smoke subset; record vendor verdicts live at 480px; capture long-path PDF/DOCX/PPTX screenshots at 320/480/720/1280 under `specs/249-toolbar-overflow/evidence/screenshots/` and visually inspect them.
7. Fold the Kamran-approved amendment into ADR/spec/tasks/evidence: ladder order, explicit filename step, remaining Wave 2/3 list, screenshots and the RC rebuild implication (RC `2026.12.2902` superseded; rebuild at landed HEAD + clean-profile smoke before launch decision). Fill changelog/handoff, run focused tests + geometry + `lint:all`, and report to Pepper without merging or pushing.

## Architecture and contracts

- No message-type or persistence changes. Device-scaled DOM items carry metadata via `PanelOverflowDeclaration`; controller is DOM-only shared by both PanelShell twins. Planner is pure and DOM-free.
- ADR 0042 records the cross-cutting measured-overflow contract, tier ladder, title contract, container-width signal, floor behaviour and vendor scope.

## Files and layers

- Shared planner/model: `src/webview/shared/overflow/*` — Jest pure unit tests.
- Controller/CSS/PanelShell twins: `src/webview/core/panelOverflow.ts`, `uiDomPanels.ts`, `components/PanelShell.tsx`, `shared/ui/panel.css` — Jest DOM/React parity + Playwright geometry.
- Surfaces: PDF/Office/XLSX/HTML outline/graph/diagram/CLI/modelers/Excalidraw/OFK — geometry matrix and existing surface suites.
- Docs/state: `docs/adr/0042-toolbar-overflow.md`, `specs/249-toolbar-overflow/*`, `CHANGELOG.md`, handoff fragment.

## Risks and out of scope

- Vendor bars are not Flow-rendered; verdicts recorded live at 480px (no folding promise).
- Flow Sheets toolbar is Wave 2 and remains on legacy slots (explicit architecture allowlist).
- Modeler secondary align/arrange toolbar wrapping is a recorded justified exception.
- The worktree branch is handed to Pepper; no merge/push/finish/publish/version bump.
