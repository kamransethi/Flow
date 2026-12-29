# Feature Specification: toolbar-overflow

**Spec**: `249-toolbar-overflow`
**Mockup**: `(manual)`
**Created**: 2026-12-29
**Status**: Implemented (2026-12-29)
**Workflow**: spec-kit

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Decisions
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: every Flow panel header fits its own container width at every pane width without overlapping, clipping, wrapping, or hiding actions; one measured overflow contract replaces the rigid `PanelShell` header layout and the one-off PDF wrap patch.
- **Scope**: Wave 0 and Wave 1 only — title shrink contract, duplicate filename removal, page input floor and atomic page/zoom units, Office duplicate Fit removal, shared measured-overflow primitive extracted from the Markdown ribbon, declared items with tiers, one `⋯` per bar, `PanelShell` React and DOM twins on the same model, floor compaction, focus preservation, all Flow-rendered Wave 1 PanelShell surfaces (PDF, DOCX, PPTX, XLSX Flow header, HTML outline, graph header, diagram viewer, CLI-diagram viewer, BPMN/DMN/Form headers, Excalidraw Flow header, OFK Flow header), geometry and planner tests, architecture guard, ADR 0042, changelog and handoff.
- **Assumptions / exclusions**: Wave 2 is explicitly deferred: graph floating bar + legend, selection (TipTap bubble) toolbar, Flow Sheets toolbar (wrap → preset menu/fold), Skills/Settings page header + rail collapse, and status bar prioritise/fold. Wave 3 is explicitly deferred: Markdown ribbon `»` merges into its `⋯`, ribbon floor degradation, focus preservation there, exact width accounting and zoom/UI-scale re-measure. Vendor toolbars (IronCalc, Excalidraw, bpmn-js/dmn-js/form-js palettes, OpenFlowKit canvas) are checked live at 480px and recorded as verdicts, not promised folding; modeler secondary alignment/arrange toolbars may keep wrapping as a recorded exception; no new dependencies, no version bump, no publish/merge/push.
- **Confirmed paraphrase**: Kamran approved Wave 0+1 on 2026-12-29 after hand-test and prototype geometry 49/49, then approved the prototype implement+validate amendment on 2026-12-29 (compact essentials before fold-standard; essential fold only as last resort; explicit non-duplicate filename truncate/drop; remaining Wave 2/3 enumerated; long-path screenshots; RC rebuild implication). Pepper provided the implementer brief and held the serial finish token.

## Approaches considered

- **Option 1**: per-surface media/container breakpoints and local wrap patches (the PDF precedent). Rejected: viewport is the wrong signal in split panes and each surface re-derives the ladder badly.
- **Option 2**: generalise the Markdown ribbon planner into a shared pure ranked planner plus a tiered planner, measure natural widths with an inert probe, observe the header with `ResizeObserver`, and let both `PanelShell` twins declare items and share one controller. Chosen.
- **Title and duplicate data**: shrink only the title, drop a filename that restates it, remove Office's duplicate Fit beside the zoom menu. Chosen as the first ladder steps.
- **Vendor bars**: scope honestly and record live 480px verdicts. Chosen; adding interception over third-party widget internals is out of scope.

## Problem

`PanelShell`'s header is a nowrap flex row with a rigid title name (`flex: none`), rigid control groups, and only primary/file shrink slots. With long titles/filenames, PDF Find and zoom readout overlap, page inputs crush, DOCX/PPTX duplicate title and filename and collide at full width, and every other panel header clips or wraps. PDF's local wrap patch never propagated and caused height jumps.

## User scenarios

- On a 14-inch laptop with a split editor or sidebar, a user opens a long-named PDF/DOCX/PPTX and still sees a readable title, reachable page/zoom/find/annotation controls, and one `⋯` menu instead of colliding controls.
- A user opens a long-named HTML outline or graph/diagram/modeler panel at 320px: controls fold into `⋯` by tier, Save/Apply/Present and the trigger never disappear, and keyboard focus moves to `⋯` when a focused action folds.
- A user at 320px still types a 3-digit page number into a usable page input; essential zoom compacts to its readout before folding.
- A user opens a file whose name differs from the title and sees it as decorative information that folds first into the tooltip; a restating filename is not repeated.

## Requirements

- **FR-001**: Title name uses `min-width: 0`, ellipsis and full tooltip; no title element is `flex: none`. Filename comparison is implemented once in `src/webview/shared/panelTitle.ts` (`fileNameRestatesTitle`) and applied by PanelShell twins. A filename that restates the title is dropped outright; an explicit non-duplicate filename step keeps a materially different filename as decorative information that truncates to its bounded width and drops before any control folds, with the tooltip/status retaining it.
- **FR-002**: Page inputs keep a usable minimum width (fits at least 3 digits plus padding), never render empty/crushed; page unit (`prev`/input/`/ N`/`next`) and zoom unit (`−`/readout/`+`) are atomic units that compact/fold together and never split across bar and menu.
- **FR-003**: Office removes its duplicate Fit button beside the zoom readout menu (which already offers Fit width/page/100%/200%); one entry point remains.
- **FR-004**: Shared pure planner extracted at `src/webview/shared/overflow/rankedModel.ts` with ribbon behaviour byte-equivalent and existing ribbon tests green; new pure tiered planner `src/webview/shared/overflow/tieredModel.ts` implements the amended ladder order: drop duplicated information (including non-duplicate filename truncate/drop) → truncate title → drop labels → fold `decorative` then `secondary` → compact `essential` units → fold `standard` → fold `essential` only as last resort at the floor (~320px). Tiers, atomic units, label drops before fold, floor compaction, 8px hysteresis on widening, commit never folds.
- **FR-005**: Shared measure/observe controller (`src/webview/core/panelOverflow.ts`) measures natural widths (including icon-only and compact variants) in an inert probe, caches widths, re-plans on header `ResizeObserver` with rAF throttling, re-measures on font/theme/label changes; no viewport media/container queries drive folding. Zoom/UI-scale re-measure is explicitly deferred to Wave 3.
- **FR-006**: Declared items carry id, label, icon, shortcut, menu group, disabled reason, toggle/checked state and tier (`commit`, `essential`, `standard`, `secondary`, `decorative`); one `⋯` per bar is always visible when there are foldable or auxiliary actions; folded items appear first in bar order under group headings, auxiliary actions follow as their own section.
- **FR-007**: `PanelShell` React and DOM twins share the same controller/model/CSS and no drift; existing static overflow entries become the auxiliary section; legacy slot-only callers still work and all Wave 1 consumers declare items; every PanelShell consumer is listed with tiers in this spec.
- **FR-008**: Floor behaviour compacts essential units (readout-only/icon-only/input floor) before `standard` folds, and folds `essential` only as a last resort after compaction at the floor (~320px); essential input-bearing units (page/search/filter inputs) never fold and stay visible/focusable at their compact floor. Commit actions and trigger are never folded or clipped; focus moves to `⋯` when a focused item folds; Esc closes menu and returns focus; `⋯` has `aria-haspopup`/`aria-expanded`; toggles expose checked state in the menu.
- **FR-009**: PDF, DOCX, PPTX, XLSX Flow header, HTML outline, graph header, diagram viewer, CLI-diagram viewer, BPMN, DMN and Form modeler headers, Excalidraw Flow header and OFK Flow header all pass geometry tests at pane widths 320/480/600/720/900/1024/1280 with long neutral title/filename: no overlapping header controls, no clipped control, `scrollWidth <= clientWidth`, constant header height, every action reachable via bar or `⋯` in ≤2 clicks, commit actions always visible, page input non-empty with usable width where applicable. PDF/DOCX/PPTX/XLSX long-path screenshots at 320/480/720/1280 are captured from the Playwright harness under `specs/249-toolbar-overflow/evidence/screenshots/` and visually checked (APPSERV Xvfb/Playwright validation; Mac/SHITBOX visual validation later).
- **FR-010**: Remove the PDF local header wrap/filename-hide container patch; no surface-local `@media`/`@container` rules in Wave 1 surfaces hide/wrap/shrink header controls; modeler secondary align/arrange wrap is recorded as a justified exception; Flow Sheets (Wave 2) remains out of scope.
- **FR-011**: Focused Jest architecture test enforces that every `PanelShell` consumer declares overflow items (Wave 2 allowlist explicit) and rejects surface-local header breakpoint patches in Wave 1 CSS.
- **FR-012**: ADR 0042 adopted as active (from the supplied draft and amendment), adr catalog regenerated; vendor verdicts for IronCalc, Excalidraw, bpmn-js/dmn-js/form-js palettes and OFK canvas recorded at 480px with method stated honestly; RC rebuild implication recorded in evidence: this changes webview bundles, so RC `2026.12.2902` is superseded and a new RC VSIX must be rebuilt at the landed HEAD with a clean-profile smoke before any launch decision (launch held, no publish).
- **FR-013**: Existing Jest and Playwright/E2E suites stay green (updated where the new contract intentionally changes assertions, e.g. dropped duplicate filename and removed Office Fit); focused planner/title/architecture tests, full geometry matrix and `lint:all` are rerun green after the amendment; `npm run gate` is green in the worktree on the code tree; no `as any`, TS suppression, lint-disable or `--no-verify`.
- **FR-014**: Spec artifacts under `specs/249-toolbar-overflow/` (spec, plan, tasks, checklist, cost, evidence, review), user-facing neutral CHANGELOG entry and handoff fragment; no merge, push, finish, publish or version bump.
- **FR-015**: Workspace hygiene and scope: only this worktree/branch, neutral examples only, no CREDENTIALS/env reads, no new dependencies.

## Clarifications

- None (unattended brief; routine decisions recorded in Decisions).

## Acceptance criteria

- **AC-001** (FR-001): `panelTitle.test.ts` covers restating/materially different filenames; `uiPanelShell.test.tsx` asserts a non-duplicate filename renders with its tooltip/status text and decorative `__file` wrapper; `panelOverflow.test.ts` asserts the bounded-width ellipsis CSS; `officeChrome.test.ts` and `pdfPanelShell.test.ts` assert restating filenames are dropped; planner test proves the decorative filename drops before any control folds; no title element `flex: none` in shared CSS.
- **AC-002** (FR-002): Pure planner unit tests cover atomic page/zoom units; geometry tests assert PDF/DOCX/PPTX page inputs remain visible, non-empty and wider than 30px at 320px; shared CSS sets the 3-digit + padding floor; each page/zoom unit folds/compacts atomically in planner tests.
- **AC-003** (FR-003): `officeChrome.test.ts` and `office-panel.spec.ts` assert the Office Fit slot is empty/hidden and Fit width/page remain in the zoom readout menu.
- **AC-004** (FR-004): `overflowModel.test.ts` stays green against the extracted ranked model; `tieredModel.test.ts` covers ladder order, tiers, units, hysteresis, floor compaction, label-drop before fold, commit never folds, compact-essential before fold-standard and essential-fold last resort.
- **AC-005** (FR-005): Geometry Playwright matrix passes at all seven widths with no overlap/clip/scroll/height change; controller code uses `ResizeObserver`, probe measurement, rAF and theme/font/mutation re-measure; no surface header fold breakpoints (architecture test).
- **AC-006** (FR-006): Geometry matrix reachability check passes (every folded action appears in `⋯` within two clicks); Menu `aria-haspopup`/`aria-expanded`/Esc focus test passes; unit tests confirm one trigger visibility model.
- **AC-007** (FR-007): `uiPanelShell.test.tsx` React/DOM parity stays green; architecture test requires `items` on all PanelShell consumers except documented Wave 2 allowlist; spec inventory table lists every consumer and tier assignment.
- **AC-008** (FR-008): Tiered planner floor/compaction/hysteresis tests prove compact essential precedes fold standard and essential folds last; Playwright focus test (focused action folds → focus to `⋯`, Esc closes and returns focus); geometry trigger never clipped at 320px; compacted zoom actions remain reachable in the menu.
- **AC-009** (FR-009): `panel-overflow-geometry.spec.ts` full matrix (14 surface/state tests × 7 widths) green after the amendment; smoke subset tagged `@smoke` green in gate; header height 47–49px constant in tests; `@screenshots` capture produces 16 long-path PDF/DOCX/PPTX/XLSX PNGs at 320/480/720/1280 under `specs/249-toolbar-overflow/evidence/screenshots/`, visually inspected and geometry-asserted first.
- **AC-010** (FR-010): PDF wrap/400px filename rules removed; architecture test passes; modeler secondary wrap exception and Wave 2 Sheets out-of-scope recorded in spec/evidence.
- **AC-011** (FR-011): `src/__tests__/architecture/panelOverflow.test.ts` passes in Jest/gate.
- **AC-012** (FR-012): `docs/adr/0042-toolbar-overflow.md` is active with amended ladder/floor/title contract; `generate:adr-catalog` clean; vendor verdict table in evidence records 480px live observations and method; evidence records that RC `2026.12.2902` is superseded and a new RC VSIX must be rebuilt at the landed HEAD with clean-profile smoke.
- **AC-013** (FR-013): `npm run gate` results recorded in evidence (passed on `f371473` pre-amendment; full gate rerun after flow-review fixes and focused tests, geometry matrix + `lint:all` recorded); no bypasses/suppressions; clean diff.
- **AC-014** (FR-014): spec/plan/tasks/checklist/cost/evidence/review present; CHANGELOG neutral entry; handoff fragment in `harness/state/handoffs/`; branch committed and clean, not merged/pushed.
- **AC-015** (FR-015): no credential/env reads, neutral fixtures only (`Quarterly-Website-Redesign-Launch-Checklist-Final-Review.docx` etc.), no dependency/version changes.

## Decisions

- **Tier assignments**: commit = Save/Apply/Present/trigger; essential = page/zoom units, search/filter inputs, core view action; standard = normal actions; secondary = less frequent actions (annotations, edit helpers, outline/fullscreen); decorative = filenames, counts, status info, expand/collapse extras.
- **Menu order**: folded items in bar order grouped by menu group headings; auxiliary PanelShell entries follow under "More" with a separator only when folded items exist. When the bar has foldable actions but none are folded yet, the trigger lists those foldable actions so it never opens an empty menu; file-only headers do not render a trigger.
- **Page and zoom units**: both share an atomic unit id; zoom ± carry `compact: "hide"` so floor compaction leaves the readout; compacted members appear in `⋯` so they stay reachable. Essential input-bearing units (page/search/filter) carry `neverFold` and stay visible/focusable at their compact floor; page unit is otherwise last among essential units.
- **Present label**: Present is commit-tier and drops to its icon with tooltip/aria-label before any fold (ladder step 3), so it fits at 320px without folding.
- **Filename**: comparison is case/punctuation-insensitive humanised title vs filename stem; restating names are omitted; different names are decorative, truncate to 24ch with ellipsis and drop before any control folds, with the full text kept in the title/file tooltip.
- **Amendment 2026-12-29 (Kamran approved prototype implement+validate)**: ladder order compact essentials before fold-standard; essential fold only as last resort at the floor; explicit non-duplicate filename truncate/drop step; remaining Wave 2/3 enumerated below; long-path screenshots and geometry matrix rerun; RC rebuild implication recorded in evidence.
- **Modeler secondary toolbar**: align/arrange toolbar wrap remains the recorded exception (secondary toolbar, not the header); header controls fold through the shared contract.
- **Vendor verdicts**: live 480px Playwright checks recorded in evidence; no folding promise for vendor DOM.
- **Flow Sheets**: Wave 2; `SheetApp.tsx` is the explicit architecture allowlist item for now.

## PanelShell consumer inventory and tiers

Every `createPanelShell` / `<PanelShell>` consumer in `src/webview` is listed here (Wave 1 converted all Flow-rendered panel headers; Wave 2 `SheetApp` stays on legacy slots by scope):

| Surface / file | commit | essential | standard | secondary | decorative / info |
| --- | --- | --- | --- | --- | --- |
| PDF `pdf-panel/pdfViewerApp.ts` | overflow trigger | page unit (`prev`/input/`/ N`/`next`), zoom unit | Find in PDF | outline toggle, Highlight, Text note | filename (auto) |
| DOCX/PPTX `office-panel/officeChrome.ts` | Present, overflow trigger | page unit, zoom unit | Find in document | — | filename (auto, restating dropped) |
| XLSX Flow header `spreadsheet-panel/SpreadsheetApp.tsx` | Save / Apply to note, overflow trigger | — | Formula reference, Cancel | — | filename (auto) |
| HTML outline `html-outline-panel/HtmlOutlineApp.tsx` | Save, overflow trigger | Filter fields | slide unit, Save to Git, Open in browser, Open as text, Edit text on slide | Show in source, Show editable text, outline toggle, Full screen | count, Expand all, Collapse all, filename (auto) |
| Graph header `graph-panel/graphWebview.ts` | overflow trigger (aux group lock) | Find node | Export as PNG, Graph settings, Link health issues | — | counts, focus status |
| Diagram viewer `diagram-viewer-panel/diagramViewerApp.ts` | Apply to note (edit mode), overflow trigger | zoom unit | Fit to window, Edit source, Cancel, Open editor | — | filename (auto) |
| CLI diagram `cli-diagram-panel/index.ts` | overflow trigger | zoom unit | Fit diagram, Edit source / Show preview only | — | status text |
| BPMN `bpmn-panel/BpmnApp.tsx` + `ModelerPanel.tsx` | Apply to note (block mode), overflow trigger | zoom unit | Grid snapping, Search diagram, Fit diagram, Cancel | — | filename (auto) |
| DMN `dmn-panel/DmnApp.tsx` + `ModelerPanel.tsx` | Apply to note (block mode), overflow trigger | zoom unit | Fit diagram, Cancel | — | filename (auto) |
| Form `form-panel/FormApp.tsx` + `ModelerPanel.tsx` | Apply to note (block mode), overflow trigger | zoom unit | Fit diagram, Cancel | — | filename (auto) |
| Excalidraw Flow header `excalidraw-panel/ExcalidrawApp.tsx` | Apply to note (block mode), overflow trigger | — | Cancel | — | filename (auto) |
| OFK Flow header `features/ofkFileEditor.ts` | overflow trigger (when file info can fold) | — | — | — | filename (auto) |
| Flow Sheets `spreadsheet-panel/SheetApp.tsx` | out of scope (Wave 2) | out of scope | out of scope | out of scope | legacy slots |

## Out of scope

Explicitly deferred remaining waves (not dropped):

- **Wave 2**: graph floating bar + legend; selection (TipTap bubble) toolbar; Flow Sheets toolbar (wrap → preset menu/fold); Skills/Settings page header + rail collapse; status bar prioritise/fold.
- **Wave 3**: Markdown ribbon `»` merges into its `⋯`; ribbon floor degradation; focus preservation there; exact width accounting; zoom/UI-scale re-measure.
- Vendor toolbar internals (IronCalc, Excalidraw, bpmn-js/dmn-js/form-js palettes, OpenFlowKit canvas); only live verdicts.
- Merge, push, feature finish, publish/release, version bump; launch is held and RC `2026.12.2902` is superseded pending rebuild at the landed HEAD.

## Testing

- Layer: pure planner via Jest (`tieredModel.test.ts`, `overflowModel.test.ts`), architecture via Jest (`panelOverflow.test.ts`), DOM/React chrome via Jest (`uiPanelShell.test.tsx`, `officeChrome.test.ts`, `pdfPanelShell.test.ts`, `reactPanelShell.test.tsx`, `graphPanelDark.test.ts`), layout geometry via Playwright harness (`panel-overflow-geometry.spec.ts` full matrix `@geometry`, smoke subset `@smoke`), E2E smoke and gate.
- Proof: `npx jest src/__tests__/webview/shared/tieredModel.test.ts src/__tests__/webview/shared/panelTitle.test.ts src/__tests__/webview/toolbar/overflowModel.test.ts src/__tests__/architecture/panelOverflow.test.ts src/__tests__/webview/ui/uiPanelShell.test.tsx`, `FLOW_PW_PORT=4391 npx playwright test src/__tests__/playwright/panel-overflow-geometry.spec.ts --grep @geometry`, `FLOW_PW_PORT=4391 npx playwright test src/__tests__/playwright/panel-overflow-geometry.spec.ts --grep @screenshots`, `npm run lint:all`, `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `src/webview/shared/overflow/rankedModel.ts`, `src/webview/shared/overflow/tieredModel.ts` | Pure shared ranked/tiered planners |
| `src/webview/core/panelOverflow.ts`, `src/webview/core/uiDomPanels.ts`, `src/webview/components/PanelShell.tsx`, `src/webview/shared/ui/panel.css` | Shared measured-overflow controller, DOM/React twins, shared CSS |
| `src/webview/shared/panelTitle.ts` | Shared filename-restates-title comparison |
| `src/webview/pdf-panel/pdfViewerApp.ts`, `pdf-panel.css` | PDF items and wrap-patch removal |
| `src/webview/office-panel/officeChrome.ts`, `officeViewerApp.ts` | DOCX/PPTX items and duplicate Fit removal |
| `src/webview/spreadsheet-panel/SpreadsheetApp.tsx` | XLSX Flow header items |
| `src/webview/html-outline-panel/HtmlOutlineApp.tsx`, css | HTML outline items and header query removal |
| `src/webview/graph-panel/graphWebview.ts`, css | Graph header items |
| `src/webview/diagram-viewer-panel/diagramViewerApp.ts` | Diagram viewer items |
| `src/webview/cli-diagram-panel/index.ts` | CLI diagram items |
| `src/webview/components/ModelerPanel.tsx`, `bpmn-panel/BpmnApp.tsx`, `dmn-panel/DmnApp.tsx`, `form-panel/FormApp.tsx` | Modeler header items |
| `src/webview/excalidraw-panel/ExcalidrawApp.tsx`, `src/webview/features/ofkFileEditor.ts` | Excalidraw/OFK Flow header items |
| `src/__tests__/webview/shared/tieredModel.test.ts`, `panelTitle.test.ts`, `src/__tests__/architecture/panelOverflow.test.ts` | Planner, title and architecture tests |
| `src/__tests__/playwright/panel-overflow-geometry.spec.ts` | 7-width geometry matrix, smoke subset and long-path `@screenshots` capture |
| `specs/249-toolbar-overflow/evidence/screenshots/` | PDF/DOCX/PPTX/XLSX long-path 320/480/720/1280 evidence PNGs |
| `docs/adr/0042-toolbar-overflow.md`, `specs/249-toolbar-overflow/*` | ADR, spec artifacts and evidence |
