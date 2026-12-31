# Feature Specification: diagram-save-host-apply

**Spec**: `275-diagram-save-host-apply`
**Mockup**: `(manual)`
**Created**: 2026-12-31
**Status**: Implemented (2026-12-31)
**Workflow**: spec-kit
**Surfaces**: Markdown note editor, drawing panel (`flowDrawing`), modeler block panels (`flowBpmn`, `flowDmn`, `flowForm`), linked diagram embed cards
**Default state**: external diagram links open their Flow file editor; inline diagram panels open full-width in the active column and Apply to note writes the note fence from the extension host
**Visual evidence**: none (no UI, reuses existing PanelStatus error state)
**Distinct from**: spec 258 and the 2026-12-31 side-by-side fix by writing the note document or linked file directly from the extension host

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

<!-- Fill before implementation: record the goal, scope, assumptions/exclusions and the owner's confirmed paraphrase. -->
- **Goal**: Saving from a diagram or drawing editor succeeds even when the Markdown note webview has been disposed, and any failed save is visible to the user instead of silently lost.
- **Scope**: external `![]()` diagram links open their real Flow file editor (file is the source of truth); inline ```drawing/```bpmn/```dmn/```form fences are updated in the note's `TextDocument` by the extension host with a guarded, queued edit; block panels open in the active column at full width; failed or conflicting applies leave the panel open with an error status; volatile OFK canvas creation stays out of scope.
- **Assumptions / exclusions**: note Apply marks the note dirty (normal save/auto-save semantics), it does not force-save the Markdown file; Mermaid conversion keeps its note-webview round trip and opens beside so the conversion continues to work; spreadsheets and linked files use their existing file editors; no new embed-format restriction is needed because host writes are guarded and serialized.
- **Confirmed paraphrase**: "external diagram links update the original file; embedded diagrams update their note block; side-by-side is not user friendly; a failed save must show an error status" (owner, 2026-12-31).

## Approaches considered

<!-- Record alternatives and the chosen approach; for a trivial change, note why no alternative was needed. -->
- **Option 1**: Keep opening block editors beside the note and retry messages to the hidden webview. Rejected: still fails when the note tab is closed or covered, and keeps the squished layout.
- **Option 2**: Limit embeds to light text formats and require heavy formats to be external files only. Not needed for robustness: the host-side fence write is guarded by format + ordinal + original body and serialized through the existing per-document edit queue; limiting formats would break existing notes.
- **Chosen**: External links open the existing Flow file editor; inline fences are applied host-side with `WorkspaceEdit` through `enqueueDocumentEdit`, guarded against concurrent note changes; panels report failure back to the panel as an error state and stay open on failure.

## Problem

The Markdown webview releases hidden tabs (`retainContextWhenHidden: false`). Diagram panels posted their saved content back to that webview, so opening an editor over the note disposed the receiver and Apply to note silently dropped the edits. Opening the panel beside the note kept the webview alive but made editing cramped and still failed if the note was not visible.

## User scenarios

- As a user, I click Open editor on a linked `![]()` BPMN/Drawing/Form/Spreadsheet file; it opens full-width in the active editor group, and Ctrl/Cmd+S saves the file while the note stays clean.
- As a user, I edit an inline drawing or BPMN block in a full-width tab, click Apply to note, and the fence in my note updates even though the note tab is hidden; returning to the note shows the new diagram.
- As a user, if the note block changed, the edit cannot be applied, or the note rejects the edit, the panel stays open and shows an error explaining that nothing was saved.

## Requirements

- **FR-001**: Linked external diagram cards open the linked file in its Flow file editor in the active column instead of the block panel; the note is not marked dirty and saved changes refresh via the linked-file watcher.
- **FR-002**: Apply to note from inline drawing/BPMN/DMN/Form panels writes the exact saved content (including drawing SVG preview and modeler preview comment) into the matching fence body in the note `TextDocument` from the extension host, without requiring the note webview to be alive.
- **FR-003**: Fence targeting is guarded by format, ordinal and original fence body; if the body changed, disappeared or is ambiguous, the edit is refused and no other block is overwritten.
- **FR-004**: Fence apply is serialized per document through the shared edit queue; a repeated Apply while one is in flight is ignored; the panel disposes only after a successful edit.
- **FR-005**: On conflict, rejection or exception the panel stays open and receives an error result; the panel shows an `alert` status with the reason and keeps the edits.
- **FR-006**: Inline diagram panels open in the active column at full width; Mermaid-to-drawing conversion keeps its existing beside flow so conversion still reaches the note webview.

## Clarifications

- None.

## Acceptance criteria

- **AC-001** (Journey, FR-001): Unit tests prove linked `LinkedContentNode` cards post an open-file request for external files and `openFileLinkTarget` opens Flow diagram/editor file types with their `vscode.openWith` view type.
- **AC-002** (FR-002): Handler tests prove a saved drawing and BPMN/DMN/Form apply a `WorkspaceEdit` to the note fence body (including preview payloads) with no note-webview message required, and the panel disposes.
- **AC-003** (FR-003): Pure locator tests and handler tests prove changed/missing/ambiguous fences are refused with no `applyEdit`.
- **AC-004** (FR-004): Concurrency tests prove a queued note edit runs before the fence apply and turns a stale target into a refusal; a second save while in flight does not apply twice.
- **AC-005** (FR-005): Handler tests prove failed `applyEdit` posts the panel save-result error and does not dispose; React panel tests prove the error status is rendered with `role=alert`.
- **AC-006** (FR-006): Handler tests prove normal block panels open in `ViewColumn.Active` while Mermaid conversion still uses `ViewColumn.Beside`.

## Out of scope

- Forcing the Markdown document to save to disk after Apply; normal dirty/save/auto-save applies.
- Reworking `/canvas` creation, OFK canvas scratch tabs, or other non-diagram panels.
- Changing the linked-file conflict UI in the webview.

## Testing

- Layer: Jest unit/React tests plus the repository gate.
- Proof: `npm test -- src/__tests__/shared/markdownCodeRanges.test.ts src/__tests__/editor/diagramFenceApply.test.ts src/__tests__/editor/handlers/excalidrawHandler.test.ts src/__tests__/editor/handlers/modelerHandler.test.ts src/__tests__/webview/panels/diagramPanelApplyError.test.tsx src/__tests__/editor/linkNavigation.test.ts src/__tests__/features/flow/graphFileTypes.test.ts src/__tests__/extensions/linkedContentOpenEditor.test.ts`; map AC-001..AC-006 to those suites plus `npm run gate`.
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `src/shared/markdownCodeRanges.ts` | Fenced block ranges with quote-prefix-aware bodies |
| `src/shared/fenceLocate.ts` | Comment-aware guarded fence lookup |
| `src/shared/flowPreview.ts` | Shared BPMN/DMN preview comment codec |
| `src/shared/excalidrawSnapshot.ts` | Shared drawing preview snapshot helper |
| `src/editor/diagramFenceApply.ts` | Host-side queued fence edit |
| `src/editor/handlers/excalidrawHandler.ts` | Drawing panel apply path and column |
| `src/editor/modelerPanel.ts` | Modeler panel apply path and column |
| `src/editor/handlers/modelerHandler.ts` | Modeler open validation |
| `src/editor/utils/linkNavigation.ts` | Open Flow files in their custom editors |
| `src/core/graph/graphFileTypes.ts` | Flow editor view-type mapping |
| `src/webview/extensions/LinkedContentNode.ts` | External-open routing and inline fence origin |
| `src/webview/extensions/contentRenderers/*` | Carry fence origin on open requests |
| `src/webview/excalidraw-panel/ExcalidrawApp.tsx` | Apply error status |
| `src/webview/components/ModelerPanel.tsx` | Apply error status from host result |
| `src/shared/messageTypes.ts`, `src/shared/payloads/*` | Message contracts |
| `src/__tests__/*` | Unit, React and integration coverage |
