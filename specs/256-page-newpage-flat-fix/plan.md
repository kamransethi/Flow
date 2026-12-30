# Implementation Plan: page-newpage-flat-fix

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-29

## Approach

Paragraph-token break: shared `isPageBreakNode`/`isPageBreakText` in
`src/shared/pageView.ts` is the single test used by the editor layout
plugin and the export splitter. Layout kinds rename divider → break.
Flat CSS removes the page shadow token, radius and empty-page elevation.
Plugin `handleKeyDown` deletes the break paragraph for Backspace/Delete
at page boundaries in one transaction (Undo-safe).

## Architecture and contracts

No schema, message, setting or persistence change. `src/shared/` gains
pure helpers only. Export always honours authored breaks; Word footer
numbers remain gated on the Page view switch.

## Files and layers

See spec.md Files table. Tests: Jest feature/integration layer plus
Electron visual proof; full gate on merged tree.

## Risks and out of scope

A standalone `\newpage` paragraph in a LaTeX-discussion note becomes a
break (token semantics, same as Pandoc). No insert command (residual).
