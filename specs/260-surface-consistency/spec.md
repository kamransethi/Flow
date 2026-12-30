# Feature Specification: surface-consistency

**Spec**: `260-surface-consistency`
**Mockup**: `(manual)`
**Created**: 2026-12-30
**Status**: Implemented (2026-12-30)
**Workflow**: spec-kit
**Surfaces**: `src/webview/cli-diagram-panel/index.ts`, `src/webview/cli-diagram-panel/cli-diagram-panel.css`, `src/webview/features/ofkFileEditor.ts`, `src/editor/ofkFileEditor.ts`, `src/editor/diagramCliFileEditor.ts`, `src/webview/diagram-viewer-panel/diagramViewerApp.ts`, `src/webview/extensions/textDiagramCard.ts`, `src/webview/shared/ui/button.css`, `src/webview/shared/ui/menu.css`, `src/webview/shared/tokens/components.css`, `src/webview/components/Button.tsx`, `src/webview/components/Dialog.tsx`, `src/webview/core/dialogForm.ts`, `src/webview/core/uiDomPanels.ts`, `src/webview/core/panelOverflow.ts`, `src/webview/office-panel/officeChrome.ts`, `src/webview/office-panel/office-panel.css`
**Default state**: On by default — no feature flag. `.mmd`, `.d2`, `.dot`, `.gv` and `.ofk` files open preview-first with the shared viewer shell and an Edit source toggle; primary actions are blue with white semibold text via the shared primary token; destructive actions use the shared red-tinted danger pattern with a red icon; the overflow menu only lists folded/auxiliary actions.
**Visual evidence**: `specs/260-surface-consistency/evidence/mermaid-viewer-light-wide.png`, `specs/260-surface-consistency/evidence/mermaid-viewer-dark-wide.png`, `specs/260-surface-consistency/evidence/mermaid-viewer-light-narrow.png`, `specs/260-surface-consistency/evidence/mermaid-viewer-dark-narrow.png`, `specs/260-surface-consistency/evidence/ofk-viewer-light-wide.png`, `specs/260-surface-consistency/evidence/ofk-viewer-dark-wide.png`, `specs/260-surface-consistency/evidence/ofk-viewer-light-narrow.png`, `specs/260-surface-consistency/evidence/ofk-viewer-dark-narrow.png`, `specs/260-surface-consistency/evidence/diagram-viewer-apply-light-wide.png`, `specs/260-surface-consistency/evidence/diagram-viewer-apply-dark-wide.png`, `specs/260-surface-consistency/evidence/diagram-viewer-apply-light-narrow.png`, `specs/260-surface-consistency/evidence/diagram-viewer-apply-dark-narrow.png`, `specs/260-surface-consistency/evidence/dialog-actions-light.png`, `specs/260-surface-consistency/evidence/dialog-actions-dark.png`, `specs/260-surface-consistency/evidence/buttons-gallery-light.png`, `specs/260-surface-consistency/evidence/buttons-gallery-dark.png`
**Distinct from**: PPTX Present by reusing its blue/white semibold primary token on Edit source, OFK Apply to note, dialog primary actions and every shared button; distinct from the old transparent red-text danger style by a shared red-tinted, red-bordered danger button with a red icon; distinct from the old `.ofk` split-pane editor by the same preview-first Mermaid/D2/Graphviz viewer shell and shell controller, with OFK view selection and structured problems added through the render adapter.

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

- **Goal**: remove four surface-consistency gaps reported for the Flow webview surfaces: duplicate menu actions in diagram file viewers, inconsistent primary actions, red-text-only destructive actions, and a separate `.ofk` file viewer shell.
- **Scope**: the `flow.cliDiagram` preview-first viewer (`.mmd`, `.d2`, `.dot`, `.gv`), the shared primary and destructive button tokens/components, the dialog primary actions, the diagram viewer's Edit source / Apply to note, the `.ofk` file viewer shell, the shared PanelShell overflow fallback used by these viewers, and the audit of UI buttons across the webview.
- **Assumptions / exclusions**: launch held and no publish; no new dependency, setting, or message type; neutral example content only; `CREDENTIALS.env` is never read or committed; OFK file view type stays `flow.ofk` so saved editor associations keep working; no changes to the OFK canvas editor; no behavior change to Mermaid/D2 rendering itself.
- **Confirmed paraphrase**: implement the four surface-consistency items in the owner's 2026-12-30 lane brief, prove them with screenshots (light/dark, narrow/wide) and tests, push early, and finish serially after the OFK lane and before alert/docs/HARNESS.

## Approaches considered

- **D1 duplicate menu actions** — Option A: hide the overflow trigger for every `PanelShell` surface. Rejected: it changes spec 249's measured-overflow contract and all geometry tests for unrelated surfaces. Option B: a folded-only overflow mode for the diagram file viewer, where the trigger appears only when an action actually folded and the menu lists only folded/auxiliary entries. Chosen: exact brief scope, keeps spec 249 behavior on other panels.
- **D2 primary action** — Option A: copy the PPTX Present styles onto each button. Rejected: creates another per-surface style to drift. Option B: move Present's blue/white semibold primary treatment into the shared `--btn-primary-*` token/class, use `createButton`/`Button` primary everywhere, and add the shared Phosphor icon helper to Edit source and Apply to note. Chosen.
- **D3 destructive action** — Option A: keep transparent red text and rely on the existing rule. Rejected: the brief explicitly rejects red text only. Option B: shared danger tokens (`--btn-danger-soft-bg`, `--btn-danger-border`) give every danger button/icon button a red-tinted, red-bordered surface with `--color-danger` text and icon; hover strengthens the tint; solid red remains only the destructive confirmation. Missing delete/remove/discard/revert icons are added through the shared icon helper, and the known React/DOM parity bugs are fixed. Chosen.
- **D4 OFK file viewer** — Option A: patch the existing split-pane `.ofk` editor to look similar. Rejected: leaves two viewer implementations and CSS. Option B: extract the preview-first viewer mount and shell from `cli-diagram-panel` into a shared module with a format render adapter; Mermaid/D2/DOT/GV and OFK both use it. Host HTML/document sync is also shared. Chosen: one shell/DNA, no shell duplication, OFK-specific views/problems live only in the adapter.

## Problem

- The diagram file viewer declares Zoom out, zoom reset, Zoom in, Fit diagram and Edit source as foldable items. At wide widths nothing is folded, so the `More actions` menu repeats every toolbar action.
- PPTX Present uses a blue, white-text, semibold primary button with a Phosphor icon, while Edit source is a gray secondary button with no icon in the `.mmd`/`.d2` viewer; Apply to note and the React dialog primary buttons do not all use the shared Button component/icon path.
- Destructive/delete buttons are transparent red text only (and several have no red icon at all), so they do not read as a shared destructive pattern; React and DOM unsaved-bar twins even disagree (`ghost` vs `danger`).
- The `.ofk` file viewer is a separate split-pane layout with its own shell, CSS and document handling, not the preview-first Mermaid/D2/Graphviz viewer shell.

## User scenarios

- As a user opening a `.mmd` or `.d2` file at normal width, I see the header actions once and no `More actions` menu repeating Zoom/Fit/Edit source; at a narrow width I can still reach the folded actions from the overflow menu.
- As a user, Edit source, OFK Apply to note and dialog primary actions look like the PPTX Present primary action: blue background, white semibold text, shared Inter font and Phosphor icon at the proper size.
- As a user, every delete/remove/discard/revert action reads as destructive at a glance: red text, matching red icon, soft red background and red border, while only a destructive confirmation's final button is solid red.
- As a user, opening a `.ofk` file shows the same preview-first viewer shell as `.mmd`/`.d2`: rendered drawing first, Edit source toggle, zoom/fit, status/error card, view picker when the diagram has views and a readable problems list; editing source updates the document and dirty/save/revert keep working.
- As a user in a note's diagram viewer, Apply to note is a shared primary button and Cancel is secondary/ghost, in both light and dark themes.

## Requirements

- **FR-001**: In the diagram file viewer (`.mmd`, `.d2`, `.dot`, `.gv`), the overflow trigger/menu must not repeat actions already visible in the header. The overflow trigger is visible only when at least one action folded/compacted or auxiliary actions exist; its menu lists only folded/auxiliary entries in bar order, and folded actions remain reachable at narrow widths.
- **FR-002**: Add shared primary-action tokens matching PPTX Present (`--btn-primary-bg` blue `--color-accent-solid`, `--btn-primary-fg` white, `--btn-primary-font-weight` semibold, shared sans font and icon sizing) and apply the shared primary variant to Edit source in the diagram file viewer and diagram viewer, Apply to note in the diagram viewer and inline text-diagram card, and all dialog primary actions via the shared `Button`/`createButton` primitives. Audit every webview primary/secondary/destructive button for stale raw classes (`btn`, `btn-*`) and mismatched variants; convert user-facing button surfaces found in the audit to shared components/tokens.
- **FR-003**: Destructive/delete actions use one shared danger pattern: red text, matching red icon, danger-subtle background, danger border, stronger tint on hover, and solid red only for the final confirm of a destructive confirmation dialog. Every delete/remove/discard/revert button/icon button gets the shared danger variant with an icon; menus/block menus keep danger-last ordering with red text/icon; React and DOM UnsavedBar twins match; remove `ui-button-ghost` overrides on danger actions.
- **FR-004**: Rebuild the `.ofk` file viewer on the same preview-first viewer shell/DNA as `.mmd`/`.d2`/`.dot`/`.gv`: one shared viewer mount/controller handles preview-first layout, Edit source toggle, zoom/fit slots, status spinner, InlineError with Retry, update debouncing and shared CSS; a format adapter supplies rendering. OFK uses its host render path with sanitized inline SVG, a view picker when multiple views exist and a structured, accessible problems list; source edits still update the `TextDocument` (dirty/save/revert) in place. Host HTML builder and document-sync logic are shared, not duplicated; the `flow.ofk` view type is preserved. Legacy `.ofk-file-*` split-pane layout/CSS is removed.
- **FR-005**: Capture and personally view Playwright screenshots of every changed surface in light and dark, narrow and wide: `.mmd` viewer at wide/narrow, `.ofk` viewer at wide/narrow (with problems/view picker state where applicable), diagram viewer with Edit source and Apply to note, dialog with primary/secondary/destructive actions, and the component-gallery button row. Store the evidence under `specs/260-surface-consistency/evidence/`.
- **FR-006**: Tests at the right layers: Jest for button/danger tokens and class parity, OFK viewer structure/sync, panel overflow folded-only behavior (if pure helper), and dialog/shared button markup; Playwright harness journeys for the `.mmd` viewer overflow/no-duplicate menu, `.ofk` preview-first/edit/view-picker/problems, diagram viewer Apply to note primary styling, dialog primary/danger styles, and visual baseline updates for the gallery; E2E update for `.ofk` file open/edit/save/revert (`28?`/`ofk-file-editor.spec.ts`) and existing custom-editor tests.
- **FR-007**: Update documentation and artifacts: `harness/docs/DESIGN.md § Buttons and danger` (primary token matching Present; danger pattern), `harness/docs/DESIGN-TOKENS.md` regenerated for token changes, `CHANGELOG.md` neutral entry, `specs/260-surface-consistency/` spec/plan/tasks/checklist/review/cost/evidence, handoff fragment, feedback fragment, and any affected acceptance rows re-verified with `npm run acceptance:verify`.
- **FR-008**: Run focused checks, mandatory `flow-review` (touches `src/shared/` and shared chrome), full `npm run gate` in the worktree, matched full Playwright/E2E/visual as needed; push early and at checkpoints; finish serially only after the OFK lane lands and before alert/docs/HARNESS; no launch, publish, version bump, force-push, `--no-verify`, or `CREDENTIALS.env` access.

## Clarifications

- None (owner lane brief; decisions recorded above).

## Acceptance criteria

- **AC-001** (Journey, FR-001): Playwright `cli-diagram-panel.spec.ts` proves the wide `.mmd`/`.d2` header has no duplicate overflow menu/trigger for visible Zoom/Fit/Edit source actions, while a narrow viewport exposes the folded actions in the overflow menu and can invoke them.
- **AC-002** (Journey, FR-002): Playwright/Jest asserts Edit source, Apply to note and dialog primary actions use the shared `ui-button-primary` class/token with blue computed background and white semibold text in light/dark, and the gallery/audit finds no stale user-facing `btn`/`btn-*` primary buttons; icons render through the shared helper at the control size.
- **AC-003** (Journey, FR-003): Playwright/Jest asserts `.ui-button-danger`/`.ui-icon-button-danger` compute a red-subtle background, danger border, red text/icon in light/dark; delete/remove/discard/revert call sites carry an icon and danger variant; solid red remains only on destructive confirmation; UnsavedBar React/DOM parity is green.
- **AC-004** (Journey, FR-004): Playwright `ofk-file-editor` / `cli-diagram-panel` harness proves `.ofk` opens preview-first with the shared shell (header slots, zoom/fit, Edit source toggle), renders sanitized inline SVG, posts document changes and updates preview, shows a view picker when multiple views exist, displays structured problems, and shows an InlineError with Retry on failure; Jest proves host HTML/document-update/sync behavior and the `flow.ofk` view type registration; E2E proves dirty/save/revert on a real `.ofk` file.
- **AC-005** (FR-005): Evidence screenshots exist under `specs/260-surface-consistency/evidence/`, cover light+dark and narrow+wide for every changed surface, and were opened/viewed before completion.
- **AC-006** (FR-006, FR-007): Focused Jest/Playwright/visual/E2E checks pass; `flow-review` review.md records findings and resolution; `lint:specs`, `lint:acceptance`, `lint:docs`, `lint:design-tokens-doc` pass; affected historical acceptance rows re-verified or explicitly listed; full gate green on the final HEAD.
- **AC-007** (FR-008): Branch pushed; finish performed serially after the OFK lane and before alert/docs/HARNESS with fresh origin integration, 0/0 verification, `ls-remote` confirmation and SHAs reported; nothing published and no credential/env file touched.

## Out of scope

- New dependencies, settings, feature flags, message types, or editor commands.
- Changing Mermaid/D2/DOT/GV rendering engines or CLI behavior.
- The OFK canvas editor (`flow.openflowCanvas`) and `.openflow.json`/`.openflow` files.
- Other spec 182 visual-uplift work (full canvas cluster F/0 guard, Copy/Export/Fullscreen in OFK viewer) beyond the shared shell/DNA required here.
- Launch, publish, release, version bump, or editing other lanes' worktrees/specs.

## Testing

- Layer: Jest for shared button model/parity/tokens (jsdom classes/structure), OFK/CLI webview mounts and host provider tests; Playwright harness for `.mmd`/`.ofk` viewers, diagram viewer, dialog, gallery and evidence captures; visual baseline update for component gallery; E2E for `.ofk` open/edit/save/revert (Windows).
- Proof: `npm test -- src/__tests__/webview/ui/uiButtonsParity.test.tsx src/__tests__/webview/features/ofkFileEditor.webview.test.ts src/__tests__/editor/ofkFileEditor.test.ts src/__tests__/webview/ui/dialogForm.test.tsx`, `npx playwright test src/__tests__/playwright/cli-diagram-panel.spec.ts src/__tests__/playwright/diagram-viewer.spec.ts src/__tests__/playwright/ofk-block.spec.ts src/__tests__/playwright/component-gallery.visual.spec.ts`, `npm run test:visual`, `npm run test:e2e -- src/__tests__/e2e/ofk-file-editor.spec.ts`, `npm run gate`.
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `src/webview/cli-diagram-panel/index.ts`, `src/webview/cli-diagram-panel/mountDiagramFileViewer.ts` (new) | Shared preview-first viewer shell and CLI/Mermaid render adapter |
| `src/webview/features/ofkFileEditor.ts` | OFK file viewer adapter on the shared viewer mount and shell |
| `src/webview/cli-diagram-panel/cli-diagram-panel.css`, `src/webview/extensions/ofk.css` | Shared viewer styles; legacy `.ofk-file-*` styles removed |
| `src/editor/diagramCliFileEditor.ts`, `src/editor/ofkFileEditor.ts` | Shared HTML builder/document-sync helper; `.ofk` provider on the shared shell |
| `src/webview/shared/ui/button.css`, `src/webview/shared/ui/menu.css`, `src/webview/shared/tokens/components.css` | Shared primary/danger tokens and styles |
| `src/webview/components/Button.tsx`, `src/webview/components/Dialog.tsx`, `src/webview/core/dialogForm.ts`, `src/webview/core/uiDomPanels.ts`, `src/webview/core/agentReviewBar.ts`, `src/webview/features/reviewTab.ts`, `src/webview/skills-panel/*`, `src/webview/utils/iconPicker.ts` | Shared primary/danger application and button audit fixes |
| `src/webview/diagram-viewer-panel/diagramViewerApp.ts`, `src/webview/extensions/textDiagramCard.ts` | Primary Edit source and Apply to note actions |
| `src/webview/core/panelOverflow.ts`, `src/webview/core/uiDomPanels.ts`, `src/webview/components/PanelShell.tsx` | Folded-only overflow mode for diagram file viewers |
| `src/webview/office-panel/officeChrome.ts`, `src/webview/office-panel/office-panel.css` | PPTX Present shares the primary token without a one-off primary style |
| `src/__tests__/...`, `specs/260-surface-consistency/*`, `CHANGELOG.md`, `harness/docs/DESIGN.md`, `harness/docs/DESIGN-TOKENS.md`, `harness/state/handoffs/...`, `harness/state/feedback/...` | Tests, evidence, docs and handoff |
