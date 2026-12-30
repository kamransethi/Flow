# Feature Specification: ofk-apply-to-note-fix

**Spec**: `258-ofk-apply-to-note-fix`
**Mockup**: `(manual)`
**Created**: 2026-12-30
**Status**: Implemented (2026-12-30)
**Workflow**: spec-kit
**Surfaces**: `src/editor/ofkFenceCanvas.ts`, `src/editor/handlers/openflowCanvasCreateHandler.ts`, `src/editor/openflowCanvasProvider.ts`, `src/editor/openflowCanvasBridge.ts`, `src/features/activation/editors.ts`, `src/__tests__/e2e/openflow-canvas.spec.ts`
**Default state**: On by default — `/canvas` in a saved note creates a linked `.openflow.json` diagram beside the note, inserts the embed, opens the canvas beside the note, and **Apply to note** writes the latest canvas JSON back into that diagram file; no setting or feature flag.
**Visual evidence**: `specs/258-ofk-apply-to-note-fix/evidence/journey-note-canvas-shape-light.png`, `specs/258-ofk-apply-to-note-fix/evidence/journey-applied-light.png`, `specs/258-ofk-apply-to-note-fix/evidence/apply-button-light-wide.png`, `specs/258-ofk-apply-to-note-fix/evidence/apply-button-light-narrow.png`, `specs/258-ofk-apply-to-note-fix/evidence/apply-button-dark-wide.png`, `specs/258-ofk-apply-to-note-fix/evidence/apply-button-dark-narrow.png`
**Distinct from**: the inline `ofk` fence workflow by writing the canvas into the linked `.openflow.json` file that the note embeds (the fence workflow serializes OFK text into the note's fence with a diff confirmation), and distinct from the previous canvas top bar by using Flow's shared primary-action button style (blue fill, white text, Inter font stack, Phosphor check icon).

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

- **Goal**: fix the OpenFlowKit canvas **Apply to note** defect from the `/canvas` slash journey (insert into a note, save the note, open the canvas, add a shape, click **Apply to note**) so the shape is written back to the originating diagram file instead of failing with "This canvas was not opened from a diagram in a note.", and make the button match Flow's shared primary-action pattern exemplified by the Office viewer's **Present** button.
- **Scope**: linked-canvas origin tracking and write-back for `/canvas`; canvas-beside-note opening so the embed survives the editor switch; immediate flush of the canvas's 800ms edit debounce before applying; clearing the canvas tab's dirty state after Apply; shared primary-action styling, font, Phosphor check icon, initial dark/light `data-theme`; unit, E2E and screenshot evidence; spec/harness artifacts, CHANGELOG and docs.
- **Assumptions / exclusions**: `/canvas` keeps creating a standalone `<name>.openflow.json` beside the note and embedding `![name](./<name>.openflow.json)` (spec 251/254 behaviour); no new setting or feature flag; fence-origin **Apply to note** keeps its serialize + diff-confirm path; no merge to `develop`, no publish, no version bump, no reading `CREDENTIALS.env` or `.env`.
- **Confirmed paraphrase**: Fix the OpenFlowKit canvas Apply to note defect for the slash `/canvas` journey; write back to the originating note/diagram; match the shared primary-action pattern of PPTX Present (blue background, white text, shared font/icon); follow the repo harness (spec scaffold, early branch push, focused tests, screenshot inspection in light/dark and narrow/wide); do not merge to develop or publish.

## Approaches considered

- **Option 1 (chosen)**: keep `/canvas` as a linked `.openflow.json` diagram, record its originating note at creation in an in-memory linked session, open the canvas beside the note so the note webview survives long enough to receive the embed reply, and on **Apply to note** save the canvas document back to that diagram file through the workbench (flushing the canvas debounce first). The button uses the shared Flow primary tokens/font/Phosphor icon in the injected top bar.
- **Option 2**: turn `/canvas` into an inline `ofk` fence like **Insert architecture diagram (OpenFlowKit)**. Rejected: it discards the named `.openflow.json` file embed that spec 251 intentionally introduced and breaks existing tests/expectations.
- **Option 3**: hide **Apply to note** on a standalone canvas file and rely on Cmd/Ctrl+S. Rejected: the journey expects the button, and a canvas opened from the note needs a clear write-back action.

## Problem

`/canvas` creates a standalone `.openflow.json` beside the note and opens the canvas editor, but **Apply to note** always calls the fence-only `applyCanvasToNote`, which requires an `ofkFenceSession`. A slash-created canvas has no fence session, so clicking the button warns "This canvas was not opened from a diagram in a note." and writes nothing. Opening the canvas in the same tab also let the hidden note webview lose the embed reply, and the canvas reports edits on an 800ms debounce, so an immediate Apply could save a stale document. The top bar used system `AccentColor`/`AccentText` and a non-Flow font with no shared icon, and its `data-theme` was never set before the bar existed.

## User scenarios

- As a user writing a note, I type `/canvas`, name the diagram, save the note, add a shape on the canvas, click **Apply to note**, and the new shape is saved into the diagram file the note embeds, with no "not opened from a diagram" warning and the canvas tab no longer dirty.
- As a user opening a fence canvas from an `ofk` block, **Apply to note** still confirms the text diff and replaces the fence body.
- As a user in light or dark Flow themes at narrow or wide window widths, the **Apply to note** button is blue with white text, uses the shared Inter font and Phosphor check icon, fits the top bar without overflow, and keeps its hover feedback.

## Requirements

- **FR-001**: `/canvas` inserted in a saved note creates `<name>.openflow.json` beside the note, replies to the note webview so the `![name](./<name>.openflow.json)` embed inserts, and opens the canvas beside the note without losing the embed; the created canvas is registered as linked to that note/diagram file.
- **FR-002**: On a slash-created linked canvas, **Apply to note** flushes the canvas's pending debounced edit first, then writes the latest canvas JSON to the originating `.openflow.json` file, clears the canvas tab's dirty state, shows no warning, and leaves the note's embed valid. A canvas with no known origin keeps the existing warning and writes nothing.
- **FR-003**: Fence-origin **Apply to note** keeps its existing behaviour: serialize to OFK text, show the diff/loss confirm, replace the fence body in the note, refuse a changed fence, and refuse a missing session.
- **FR-004**: The canvas top bar's **Apply to note** button uses the shared primary-action pattern: Flow blue `#155DFF` background, white `#FFFFFF` text, shared Inter-first font stack, 14px Phosphor Duotone check icon, 24px small-button height, 600 weight, shared radius and hover (`#0042E0` light, `#1F64FD` dark), shared button classes, and shared secondary styling for **Export**; the bar receives the initial light/dark `data-theme` and fits both narrow and wide layouts.
- **FR-005**: Jest tests cover linked write-back, preferred canvas document save, missing text refusal, fence refusal unchanged, linked session registration on create, provider save, and bridge markup/style/CSP; E2E tests cover the real VS Code `/canvas` slash journey through Apply to note and computed button style/geometry in light/dark and narrow/wide, with screenshots captured and inspected.
- **FR-006**: Spec 258 artifacts, `review.md`, `CHANGELOG.md`, diagrams docs and `harness/state/escaped-defects.json` record the defect/fix; focused checks and `npm run gate` pass on the branch; branch push only, no merge to `develop`, no publish, no version bump.

## Clarifications

- **Linked write-back target**: the originating diagram file (`.openflow.json`) is the source of truth the note embeds; writing canvas JSON back updates the diagram the note points at without rewriting the note body. This matches "originating note/diagram" for the slash-created linked canvas.
- **Immediate Apply**: the canvas bundle flushes edits on an 800ms debounce; the bridge triggers its own `pagehide` flush and waits one task before posting Apply so a click immediately after adding a shape still writes the shape.
- **Button style**: shared primary tokens match the PPTX **Present** button in both light and dark Flow themes (`#155DFF` fill, white text, 24px small height, 600 weight); the icon uses the shared Phosphor `check` glyph with the `phosphor-icon` class.
- **Opening beside**: the canvas opens via `vscode.openWith(..., { viewColumn: ViewColumn.Beside })`, keeping the note visible and alive while the embed reply is processed.

## Acceptance criteria

- **AC-001** (Journey, FR-001, FR-002, FR-005): E2E `src/__tests__/e2e/openflow-canvas.spec.ts` runs `/canvas` in an empty saved note, creates `diagram.openflow.json`, saves the note with the embed, adds a shape, clicks **Apply to note**, asserts the diagram file changed with `pages[0].nodes.length > 0`, no "not opened from a diagram" toast, and no dirty tab; evidence screenshots `journey-note-canvas-shape-light.png` and `journey-applied-light.png` are viewed.
- **AC-002** (FR-002, FR-003, FR-005): Jest `ofkFenceCanvas.test.ts`, `openflowCanvasCreateHandler.test.ts` and `openflowCanvasProvider.test.ts` prove linked write-back + preferred `saveDocument`, missing-text refusal, session registration, fence flows unchanged, and no-session refusal.
- **AC-003** (FR-004, FR-005): E2E computed-style assertions and Jest `openflowCanvasBridge.test.ts` prove blue background, white text, Inter font, Phosphor check icon, 600 weight, 24px height, theme hover colours, light/dark `data-theme`, narrow/wide fit; all six evidence screenshots are viewed.
- **AC-004** (FR-006): Spec/plan/tasks/checklist, `review.md`, CHANGELOG/docs, escaped-defect entry and handoff exist; focused Jest/E2E checks pass; full `npm run gate` passes; branch is pushed with no develop merge/publish/version bump.

## Out of scope

- Changing `/canvas` to insert an inline `ofk` fence or deleting/replacing the linked `.openflow.json` file on Apply.
- Merging to `develop`, publishing, releasing, version bumps, reading `.env`/`CREDENTIALS.env`, or editing other lanes' specs/worktrees.
- Restyling the third-party OpenFlowKit canvas interior beyond the Flow-injected top bar; fixing unrelated canvas scrollbar/rendering quirks.

## Testing

- Layer: Jest host/bridge unit tests + real VS Code Electron E2E (journey, computed styles, screenshots) + `npm run gate`.
- Proof: `npx jest src/__tests__/editor/ofkFenceCanvas.test.ts src/__tests__/editor/handlers/openflowCanvasCreateHandler.test.ts src/__tests__/editor/openflowCanvasProvider.test.ts src/__tests__/editor/openflowCanvasBridge.test.ts`; `npx playwright test --config playwright.e2e.config.ts src/__tests__/e2e/openflow-canvas.spec.ts`; `npm run gate`; `npm run lint:specs`; evidence under `specs/258-ofk-apply-to-note-fix/evidence/`.

## Files

| File | Role |
| --- | --- |
| `src/editor/ofkFenceCanvas.ts` | linked-canvas origin session and write-back branch in `applyCanvasToNote` |
| `src/editor/handlers/openflowCanvasCreateHandler.ts` | register linked origin, open canvas beside note |
| `src/editor/openflowCanvasProvider.ts` | `saveDocument` through workbench save for dirty state |
| `src/features/activation/editors.ts` | pass `saveCanvas` dependency to the apply command |
| `src/editor/openflowCanvasBridge.ts`, `src/editor/flowChromeColors.ts`, `src/editor/flowChromeColors.json` | shared primary-action top bar style, Phosphor check icon, theme attr, debounce flush on Apply; host chrome colour values mirroring Flow tokens |
| `src/__tests__/editor/{ofkFenceCanvas,openflowCanvasBridge,openflowCanvasProvider}.test.ts`, `src/__tests__/editor/handlers/openflowCanvasCreateHandler.test.ts` | focused Jest coverage |
| `src/__tests__/e2e/openflow-canvas.spec.ts` | real VS Code journey, style/theme/width assertions and evidence capture |
| `src/__tests__/e2e/41-performance-p0.spec.ts` | macOS platform modifier keys for the pre-existing performance smoke tests so the gate can pass on macOS |
| `specs/258-ofk-apply-to-note-fix/*` | spec, plan, tasks, checklist, review, evidence, cost |
| `CHANGELOG.md`, `docs/site/03.diagrams/01.diagrams.md`, `harness/state/escaped-defects.json` | user docs and escaped-defect record |
