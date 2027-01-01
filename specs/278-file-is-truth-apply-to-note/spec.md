# Feature Specification: file-is-truth-apply-to-note

**Spec**: `278-file-is-truth-apply-to-note`
**Mockup**: `(manual)`
**Created**: 2026-12-31
**Status**: Implemented (2026-12-31)
**Workflow**: spec-kit
**Surfaces**: `src/editor/blockSourceApply.ts`, `src/editor/handlers/excalidrawHandler.ts`, `src/editor/handlers/spreadsheetHandler.ts`, `src/editor/modelerPanel.ts`, `src/editor/handlers/linkedContentHandler.ts`, `src/webview/components/ModelerPanel.tsx`, `src/webview/excalidraw-panel/ExcalidrawApp.tsx`, `src/webview/spreadsheet-panel/SpreadsheetApp.tsx`, `src/webview/extensions/LinkedContentNode.ts` <!-- lint-docs-ignore -->
**Default state**: On by default — no feature flag. Applying from the drawing, spreadsheet, BPMN, DMN or Form editor opens it full-screen and writes the block straight to its source: one exact fenced-body edit in the note for inline blocks, or the linked file itself for external blocks; stale/ambiguous blocks stop with an in-panel conflict message and a one-step Undo toast restores a completed apply.
**Visual evidence**: `specs/278-file-is-truth-apply-to-note/evidence/inline-form-panel-fullscreen-light.png`, `specs/278-file-is-truth-apply-to-note/evidence/inline-form-applied-light.png`, `specs/278-file-is-truth-apply-to-note/evidence/external-form-applied-light.png`, `specs/278-file-is-truth-apply-to-note/evidence/external-conflict-dark.png`
**Distinct from**: the previous Apply-to-note round-trip (which opened block editors beside the note so a live Markdown webview could receive saved content) by making the source file the truth — full-screen editors write one exact WorkspaceEdit body or the linked file directly with open-time version/hash conflict checks; distinct from the OpenFlowKit canvas `/canvas` Apply flow by covering drawing, spreadsheet, BPMN, DMN and Form block editors and their inline fences/external sidecars.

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

- **Goal**: make Apply to note file-is-truth for all block editors (drawing, spreadsheet, BPMN, DMN, Form): inline blocks edit the note source directly at the exact fenced-body range preserving frontmatter, bytes and line endings; external blocks write their own linked file; editors open full-screen with the Beside workaround removed; concurrent changes stop as a conflict; completed applies have a one-step Undo.
- **Scope**: block open metadata (mode, file path, revision, raw source content), host-side source apply/hash/conflict logic, direct linked-file writes, panel conflict UI, full-screen panel columns, panel save/cancel disposal and Undo toast, unit and E2E tests, evidence screenshots, spec/docs/changelog artifacts, branch push proof.
- **Assumptions / exclusions**: the note's `TextDocument` is the in-memory truth while open and is saved after an inline apply; external write uses the existing revision/atomic-write rules; Mermaid→Drawing conversion keeps its existing editor-webview replacement path; no new setting, feature flag or dependency; no merge to develop, no publish, no version bump, no `.env`/`CREDENTIALS.env` access.
- **Confirmed paraphrase**: implement the approved file-is-truth apply-to-note brief from the session history — direct source write, self-writing external files, full-screen editors without Beside, version+hash conflict stop with conflict UI, one-step undo, journeys/screenshots, gate, push branch and prove it on origin.

## Approaches considered

- **Option 1 (chosen)**: host-owned `blockSourceApply.ts` captures document version + SHA-256 of normalized raw block content (and external file revision) at open; on Apply it parses fenced blocks in the current source, requires exactly one unchanged match, then applies one minimal `WorkspaceEdit` replace of the body (CRLF/LF preserved, frontmatter untouched) and saves; external blocks use a direct atomic/xlsx writer with expected-revision conflict check; panel opens Active and receives a conflict result message when stopped; success shows an Undo toast backed by a closure that restores the prior body/bytes. <!-- lint-docs-ignore -->
- **Option 2**: keep posting `*_SAVED` to the note webview and make the webview write through its existing serialization. Rejected: the note webview is disposed when hidden, which is why the Beside workaround existed; still couples Apply to note to a live webview and loses one-step source-level undo.
- **Option 3**: write the whole note file from the host with `workspace.fs`. Rejected: rewrites untouched bytes, loses undo/cursor integration, and risks dropping unsaved editor state; the exact WorkspaceEdit range keeps untouched bytes intact.

## Problem

Applying a block editor used the note webview as a courier: panels opened beside the note so a hidden-tab-disposed Markdown webview stayed alive, saved content posted back to that webview, and external edits were staged as drafts in the note instead of writing their own files. That fails when the webview is gone, leaves external files stale until note save, rewrites more than the block, and has no safe answer for concurrent source edits.

## User scenarios

- As a note author, I open a form/drawing/BPMN/DMN block's full-screen editor, edit it, click **Apply to note**, and the source Markdown file itself has the new block body immediately — with its frontmatter, CRLF/LF and surrounding bytes intact — and an **Undo** action restores the previous body in one step.
- As a note author with an external `.form`/`.bpmn`/`.excalidraw`/`.xlsx` linked block, **Apply to note** writes the linked file itself; the note body stays byte-identical and its card previews the new file content.
- As a note author with a block open, if the note block changed or became ambiguous (or the external file changed on disk), **Apply to note** writes nothing and the panel stays open showing a conflict message.
- As a user, block editors open as full-screen tabs, not squeezed beside the note.

## Requirements

- **FR-001**: Inline Apply to note writes only the block body into the note `TextDocument` with one `WorkspaceEdit` exact range, preserving frontmatter, surrounding bytes and the block's line endings (LF/CRLF), and saves the document.
- **FR-002**: External Apply to note writes the linked file itself atomically (text) or through the native xlsx writer (binary) using the existing revision conflict rules; the note content is not modified.
- **FR-003**: Drawing, spreadsheet, BPMN, DMN and Form block editors open in the full-screen active column; the Beside workaround is removed for all of them.
- **FR-004**: At open the host records the note document version, normalized raw block content hash (and external file revision). On Apply an inline block applies only when exactly one matching unchanged fence exists; otherwise (changed, missing or duplicated) it stops and returns a conflict result. An external block stops when the disk revision differs. Conflict/error results keep the panel open and render an in-panel conflict/error UI; success closes the panel.
- **FR-005**: A completed Apply returns a one-step undo path: the success toast offers **Undo**, which restores the prior body (or previous linked-file bytes) if still unambiguous/revision-matched.
- **FR-006**: Jest covers fence parsing with frontmatter/CRLF, unique unchanged inline apply, conflict stop, one-step undo, saved content composition, external file write/conflict, and all three handler families; real VS Code E2E covers inline apply, external self-write, external conflict UI and full-screen geometry with screenshots.
- **FR-007**: Spec/plan/tasks/checklist/review/cost/evidence, CHANGELOG, docs, handoff and branch push proof exist; focused checks and `npm run gate` pass; nothing is merged/published/version-bumped.

## Clarifications

- **Conflict rule**: version+hash are captured at open; the apply is allowed when the current source still contains exactly one unchanged block matching that hash. A changed note version with one unchanged block still applies (edits elsewhere in the note are safe); changed/duplicated/missing blocks stop with conflict UI. External files compare the current disk revision to the open revision.
- **Undo**: inline apply is a single WorkspaceEdit (VS Code undo stack) and additionally offers a one-step **Undo** toast that writes the prior body back; external apply Undo restores the previous raw bytes when the file revision still matches the post-apply revision.
- **Mermaid conversion**: converting a Mermaid block to a drawing still replaces the mermaid node through the note editor webview, because no drawing block source exists before conversion.

## Acceptance criteria

- **AC-001** (Journey, FR-001, FR-003, FR-006): E2E `src/__tests__/e2e/45-file-is-truth-apply-to-note.spec.ts` opens an inline CRLF form block from a note in a full-screen panel, adds a field, clicks Apply to note, and proves the disk file gained the field while keeping frontmatter/CRLF/tail bytes exact and the panel full width; screenshots `inline-form-panel-fullscreen-light.png` and `inline-form-applied-light.png` are viewed. <!-- lint-docs-ignore -->
- **AC-002** (Journey, FR-002, FR-006): E2E same spec opens an external `.form` block, adds a field, clicks Apply to note, proves the external file changed and the note is byte-identical; screenshot `external-form-applied-light.png` is viewed.
- **AC-003** (Journey, FR-004, FR-006): E2E same spec changes the external file on disk while its editor is open, clicks Apply to note, proves the write stops, the disk content is preserved, and the panel shows the conflict InlineError; screenshot `external-conflict-dark.png` is viewed.
- **AC-004** (FR-001, FR-002, FR-004, FR-005): Jest `blockSourceApply.test.ts` and the excalidraw/spreadsheet/modeler handler tests prove exact range/CRLF/frontmatter preservation, single WorkspaceEdit, unique-unchanged conflict stop, conflict message dispatch, external write/conflict, composition, and one-step undo. <!-- lint-docs-ignore -->
- **AC-005** (FR-007): `lint:all`, focused tests, E2E and acceptance reverify pass, `review.md` is recorded, and the spec artifacts are pushed to `develop` for cross-machine comparison; no code from this worktree is landed, and no publish/version bump.

## Out of scope

- Changing Mermaid/D2/OFK canvas Apply-to-note flows beyond the existing Mermaid→Drawing conversion path.
- Merging to `develop`, publishing, releasing, version bumps, or touching other lanes/worktrees.
- New settings, flags, dependencies, or redesigning the block editor interiors.

## Testing

- Layer: Jest host unit/handler tests (jsdom-free) + real VS Code Electron E2E journey/computed layout/evidence screenshots + full gate.
- Proof:
  - `npx jest src/__tests__/editor/blockSourceApply.test.ts src/__tests__/editor/handlers/excalidrawHandler.test.ts src/__tests__/editor/handlers/spreadsheetHandler.test.ts src/__tests__/editor/handlers/modelerHandler.test.ts` <!-- lint-docs-ignore -->
  - `FLOW_ACCEPTANCE_CAPTURE=1 xvfb-run -a npx playwright test --config playwright.e2e.config.ts src/__tests__/e2e/45-file-is-truth-apply-to-note.spec.ts` <!-- lint-docs-ignore -->
  - `npm run gate`

## Files

| File | Role |
| --- | --- |
| `src/editor/blockSourceApply.ts` | File-is-truth apply core: fence parser, hash, snapshot, exact inline edit, external direct write, composition, conflict/undo result, Undo toast/panel result | <!-- lint-docs-ignore -->
| `src/editor/handlers/linkedContentHandler.ts` | Direct atomic/bytes/xlsx linked-file write helpers with revision conflict |
| `src/editor/handlers/excalidrawHandler.ts`, `spreadsheetHandler.ts`, `modelerPanel.ts`, `handlers/modelerHandler.ts` | Block panel open metadata + Active column + direct Apply on save |
| `src/shared/messageTypes.ts`, `src/shared/payloads/modelerPayloads.ts`, `excalidrawPayloads.ts`, `src/webview/core/extensionEventBus.ts` | Open metadata fields and `blockApplyResult` host→panel message |
| `src/webview/extensions/LinkedContentNode.ts`, `contentRenderers/*`, panel apps | Pass source metadata on open; render conflict/error InlineError in drawing/modeler/spreadsheet panels |
| `src/__tests__/editor/blockSourceApply.test.ts`, handler tests, `src/__tests__/e2e/45-file-is-truth-apply-to-note.spec.ts` | Unit and real VS Code journey evidence | <!-- lint-docs-ignore -->
| `specs/278-file-is-truth-apply-to-note/*`, `CHANGELOG.md`, `docs/site/03.diagrams/01.diagrams.md`, `harness/state/*` | Spec, evidence, docs and handoff/proof artifacts |
