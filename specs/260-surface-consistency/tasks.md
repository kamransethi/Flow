# Tasks: surface-consistency

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Menu dedupe, shared primary and danger patterns

- [x] T001 Add folded-only overflow mode to `panelOverflow.ts`/`uiDomPanels.ts` (and React `PanelShell.tsx` parity if touched) and opt the `.mmd/.d2/.dot/.gv` viewer into it; add Playwright coverage for no duplicate menu at wide width and folded-action reachability at narrow width (FR-001, AC-001)
- [x] T002 Move PPTX Present's primary treatment into shared `--btn-primary-*` tokens/classes, remove the one-off Present primary override, apply shared primary with icons to Edit source, OFK Apply to note and React `Dialog`/DOM dialog primary actions; audit all webview buttons and fix mismatched raw/secondary/danger call sites (FR-002, AC-002)
- [x] T003 Implement the shared red-tinted, red-bordered danger button/icon-button pattern with red icons, add missing destructive icons/defaults, fix ghost-class overrides and UnsavedBar React/DOM drift; keep solid red only for destructive confirmation (FR-003, AC-003)
- [x] T004 Update DESIGN.md buttons/danger + primary wording; regenerate DESIGN-TOKENS.md; add/update Jest parity and Playwright gallery/visual baselines (FR-003, FR-007, AC-002, AC-003, AC-006)

## Phase 2: OFK viewer rebuild on the shared shell

- [x] T005 Extract the preview-first viewer mount/shell from `cli-diagram-panel` into `mountDiagramFileViewer.ts` with render adapters; keep Mermaid/CLI behavior and tests green (FR-004, AC-004)
- [x] T006 Rebuild `src/webview/features/ofkFileEditor.ts` on that mount/shell with OFK render adapter (sanitized inline SVG, view picker, structured problems, InlineError Retry, preview-first + Edit source, document sync), remove legacy `.ofk-file-*` split-pane layout/CSS; share host HTML/document-sync with `ofkFileEditor.ts` provider keeping `flow.ofk` (FR-004, AC-004)
- [x] T007 Update/add Jest, Playwright harness and E2E tests for `.ofk` preview-first open/edit/save/revert/views/problems/errors and shared viewer chrome (FR-004, FR-006, AC-004)

## Phase 3: Evidence, review, gate and serial finish

- [x] T008 Capture and personally view light+dark narrow+wide screenshots of every changed surface (`.mmd` viewer, `.ofk` viewer, diagram viewer Apply to note, dialog actions, button gallery) under `specs/260-surface-consistency/evidence/` (FR-005, AC-005)
- [x] T009 Re-verify affected historical acceptance rows and update CHANGELOG, spec tasks/checklist, handoff/feedback fragments; run `flow-review` and record `review.md` findings/resolution (FR-006, FR-007, FR-008, AC-006)
- [ ] T010 Run focused checks, full `npm run gate` plus matched Playwright/E2E/visual, push branch at checkpoints; finish serially after OFK lane lands, fresh origin integration, 0/0 + `ls-remote`, report SHAs; no publish/launch/CREDENTIALS access (FR-008, AC-007)
