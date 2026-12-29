# Implementation Plan: slash-insert-focus

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-29

## Approach

- Add `insertFenceBlock(editor, fence)` in `src/webview/core/fenceInsert.ts` (its own module: editorCommands.ts is at the 800-line cap): insert the markdown fence, find the top-level block holding the selection, and when that block is a diagram/linked-content node with no editable contentDOM, move the selection into the paragraph after it (reusing an empty paragraph, otherwise inserting one) and focus the editor. For text-diagram node types (mermaid, ofk, d2, dot) also emit `diagram:edit-inline` with the editor and block position.
- `createTextDiagramCard` accepts an optional `editInlineTarget { editor, getPos }`, subscribes to `diagram:edit-inline`, and when the target matches opens the split editor with the source selected. Mermaid, CLI diagram and OpenFlowKit NodeViews pass their editor/getPos.
- Route Mermaid, OpenFlowKit and every `FENCES` command in `builtinCommands.ts` through the helper. TOC and callouts keep direct inserts (editable content).

## Architecture and contracts

- Webview only. No host messages, no `src/shared/` change. One new typed intra-webview event on the existing extension event bus.
- Layering: `core/` commands emit the event; `extensions/` cards subscribe. No new imports from core into extensions.

## Files and layers

- `src/webview/core/fenceInsert.ts`, `src/webview/core/editorCommands.ts`, `src/webview/core/builtinCommands.ts`, `src/webview/core/extensionEventBus.ts` — command layer, Jest.
- `src/webview/extensions/textDiagramCard.ts`, `mermaid.ts`, `cliDiagram.ts`, `ofk.ts` — NodeView layer, Jest.
- `src/__tests__/core/slashInsertFocus.test.ts` — production-extension Jest/jsdom journey tests.
- `harness/state/escaped-defects.json` — defect log.

## Risks and out of scope

- Auto-opening the split editor changes the post-insert visual state for text diagrams; that is the intended journey (type the diagram now), and Escape keeps the template.
- If a card is not mounted (headless), the selection still lands safely after the block; typing goes to the note, never the document top.
- No publish; RC rebuild and visual retest are follow-ups for the coordinator.
