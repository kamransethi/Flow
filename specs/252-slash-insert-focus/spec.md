# Feature Specification: slash-insert-focus

**Spec**: `252-slash-insert-focus`
**Mockup**: `(manual)`
**Created**: 2026-12-29
**Status**: Implemented (2026-12-29)
**Workflow**: spec-kit
**Surfaces**: slash menu, block menu, toolbar Insert, command palette (all run the same editor commands); Markdown editor diagram cards
**Default state**: clean profile, default settings; a note whose H1 is followed by a paragraph and an empty paragraph where the slash command is typed
**Visual evidence**: RC visual test 2026-12-29 screenshots `H1-mermaid-inserted-*` (status bar Ln 1, Col 1 after insert) and `H1-mermaid-typed-*` (typed source corrupting the H1); retest on the rebuilt RC after this fix
**Distinct from**: the diagram viewer tab and the More menu "Edit inline" entry; this spec is about where focus and selection land immediately after an insert command runs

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

- **Goal**: after a slash/block/toolbar insert of a diagram or fence block, focus and selection land somewhere safe and useful — never at the document top — so typing immediately afterwards edits the new diagram (text diagrams) or the paragraph after the block (other fences), and never corrupts earlier content.
- **Scope**: the shared fence-insert path in `src/webview/core/editorCommands.ts` and `src/webview/core/builtinCommands.ts`; the text-diagram card (`src/webview/extensions/textDiagramCard.ts`) opening its inline source editor on request; regression tests; an escaped-defect log entry. Launch held, no publish.
- **Assumptions / exclusions**: the template source is selected in the inline editor so typing replaces it; Cancel (Escape) keeps the template. No change to paste, file load, or typing a fence by hand. No publish or version bump.
- **Confirmed paraphrase**: RC 2026.12.2902 visual test P1 — slash-insert Mermaid, focus jumps to document top, typing corrupts the H1 instead of editing the diagram; reproduced Mac and Linux. Fix focus/selection after slash inserts, check all diagram/fence inserts, regression tests, review, full gate, serial finish.

## Approaches considered

- **Option 1 (chosen)**: one shared insert helper. It inserts the fence, then moves the ProseMirror selection out of any node whose NodeView has no editable contentDOM into the paragraph after the block (creating it when needed), focuses the editor, and for text-diagram cards (Mermaid, OpenFlowKit, D2, DOT) asks the card to open its inline source editor focused with the template selected.
- **Option 2**: cursor after the block only, no inline editor. Safe, but typing then lands in the note body, not the diagram the user just asked to create; the RC journey (type the diagram) still fails.
- **Option 3**: NodeSelection on the inserted block. Rejected: typing with a node selection replaces the whole diagram.
- **Option 4**: give diagram NodeViews a contentDOM. Rejected: the card DOM (toolbar, preview, textarea) is deliberately not document content (`ignoreMutation`), and making it editable ProseMirror content is a large, risky change.

## Problem

`insertContent(fence, { contentType: "markdown" })` leaves the ProseMirror selection at the end of the inserted node's text. For Mermaid/OpenFlowKit/D2/DOT and linked-content fences (drawing, BPMN, DMN, form) the NodeView renders a card with no contentDOM, so the browser cannot represent that selection inside the contenteditable; the DOM selection collapses to the start of the document and ProseMirror adopts it (status bar Ln 1, Col 1, Heading 1 style). The next keystrokes edit the H1. Editable inserts (plain code block, TOC, callout, table) do not have this problem because their content is real editable DOM.

## User scenarios

- As a user, I type `/mermaid` in an empty paragraph, press Enter, and immediately type my diagram source, so that the diagram changes and the rest of the note is untouched.
- As a user, I insert a D2, DOT or OpenFlowKit diagram the same way and land in its source editor with the template selected.
- As a user, I insert a drawing/BPMN/DMN/form/Draw.io fence and my cursor lands in the paragraph after the block, so typing continues the note below the diagram.
- As a user, I insert any of these mid-document, above existing text, and typing afterwards does not edit the heading or the following block's existing text.

## Requirements

- **FR-001**: After a Mermaid, OpenFlowKit, D2 or DOT insert command, the card's inline source editor is open and focused with the template source selected; typing replaces the template source and no other document text changes.
- **FR-002**: After any diagram/fence insert command, the ProseMirror selection is never inside a node whose NodeView has no editable contentDOM, and never at the document start unless the block was inserted there; it sits in the paragraph after the inserted block (created when the next block is not an empty paragraph).
- **FR-003**: Editable inserts keep their current landing spot: plain code block and TOC inside the code, callout inside the callout, table in its first cell.
- **FR-004**: The fix is in the shared command path, so slash menu, block menu, toolbar and palette inserts behave identically, and slash trigger consumption (spec 250) is unchanged.

## Clarifications

- None. Escape cancels the inline edit and keeps the template; Ctrl/Cmd+Enter applies, as with the existing split editor.

## Acceptance criteria

- **AC-001** (FR-001): Journey test on the production extension set: H1 + paragraph + `/mermaid` paragraph, run the slash command, the Mermaid source textarea is focused with the template selected, typing a new source and applying changes only the diagram node; the H1 text is unchanged. Same for OpenFlowKit, D2 and DOT.
- **AC-002** (FR-002): For drawing, BPMN, DMN, form and Draw.io inserts, selection after the command is a text selection in the paragraph immediately after the inserted block; typing inserts there and the H1 is unchanged. Mid-document insert above existing text also lands in a new empty paragraph after the block, not inside the following block.
- **AC-003** (FR-003): Plain code block, TOC, callout and table inserts keep selection inside the inserted editable content.
- **AC-004** (FR-004): The registry-enumerated slash contract test (spec 250) still passes, and the full gate is green on the merged tree.

## Out of scope

- Opening the inline editor for diagrams inserted by paste, drag-drop, conversion, or file load.
- Focus behaviour after Apply/Cancel in the split editor beyond existing behaviour.
- The spreadsheet insert (NodeSelection plus filename prompt on mount) and picker-based inserts (file link, image, emoji), which already take focus themselves.
- Publishing or rebuilding the RC; that is reported as a follow-up need, launch stays held.

## Testing

- Layer: Jest/jsdom on the production extension set (`buildPanelsTestEditor`), the layer that can assert selection, DOM focus and typed-text destination; plus the existing slash contract suite. Visual retest of journey H on the rebuilt RC is the hand-test follow-up.
- Proof: `npx jest src/__tests__/core/slashInsertFocus.test.ts src/__tests__/core/slashCommandContract.test.ts --no-coverage` maps AC-001 to AC-004.
- `npm run gate` on the feature tree and again on the merged tree at finish.

## Files

| File | Role |
| --- | --- |
| `src/webview/core/fenceInsert.ts` | Shared fence-insert helper with safe selection landing |
| `src/webview/core/editorCommands.ts` | Mermaid/OpenFlowKit commands use the helper |
| `src/webview/core/builtinCommands.ts` | Fence insert commands use the shared helper |
| `src/webview/core/extensionEventBus.ts` | Typed `diagram:edit-inline` event |
| `src/webview/extensions/textDiagramCard.ts` | Opens the split editor on request; exposes `startEditing` |
| `src/webview/extensions/mermaid.ts`, `src/webview/extensions/cliDiagram.ts`, `src/webview/extensions/ofk.ts` | Pass the edit-inline target to the card |
| `src/__tests__/core/slashInsertFocus.test.ts` | Regression tests (AC-001 to AC-003) |
| `harness/state/escaped-defects.json` | Escaped-defect log entry for the RC P1 |
