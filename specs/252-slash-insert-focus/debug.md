# Debug: slash-insert Mermaid focus jumps to document top (RC P1)

## Observed vs expected

- Observed (RC 2026.12.2902 @7d87300, Mac and Linux): slash-insert Mermaid renders the template, status bar shows Ln 1, Col 1 with Heading 1 style; typing the diagram source corrupts the H1 (`# graph TD ... # B --> C[Publish]Mermaid Typing`).
- Expected: typing edits the new diagram; the rest of the note is untouched.

## Reproduction (smallest reliable)

Jest/jsdom on the production extension set (`buildPanelsTestEditor` with codeBlock, mermaid, d2, dot, drawio, excalidraw, ofk, linkedContent): document `# Mermaid Typing`, a paragraph, a `/mermaid` paragraph; run each insert command through `runBlockMenuCommand` with the slash range and record the selection.

Result before the fix: every fence insert leaves a TextSelection at the end of the inserted node's text — inside `mermaid` (pos 151 of 154), `ofk`, `d2`, `dot`, and `linkedContent` (drawing/bpmn/dmn/form). Plain code block, TOC, callout and table also land inside their content, but that content is editable DOM.

## Root cause

`insertContent(fence, { contentType: "markdown" })` places the selection inside the inserted node. Diagram and linked-content NodeViews render a card with no contentDOM (`ignoreMutation: () => true`), so the browser cannot represent a DOM selection inside them; it collapses to the start of the contenteditable and ProseMirror adopts that DOM selection. Hence Ln 1, Col 1 and typing into the H1. The command layer never repositions selection or focus after the insert.

## Fix

Shared helper in the command layer: after inserting a fence whose block has no editable contentDOM, move the selection to the paragraph after the block (creating it when needed), focus the editor, and for text-diagram cards open the inline source editor focused with the template selected. See plan.md.

## Regression check

`src/__tests__/core/slashInsertFocus.test.ts`: journey tests per insert family asserting DOM focus, selection landing spot, and where typed text ends up (H1 unchanged).
