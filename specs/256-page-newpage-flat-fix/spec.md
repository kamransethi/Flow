# Feature Specification: page-newpage-flat-fix

**Spec**: `256-page-newpage-flat-fix`
**Mockup**: `(manual)`
**Created**: 2026-12-29
**Status**: Implemented (2026-12-29)
**Workflow**: spec-kit
**Surfaces**: Markdown editor Page view, Word/PDF export, docs site
**Default state**: Page view on by default (spec 245 amendment); launch held, RC only
**Visual evidence**: Electron screenshot of a multi-page `\newpage` document, viewed by the implementing agent (path recorded in handoff)
**Distinct from**: presentation mode slide splitting (still `---`), automatic pagination (unchanged)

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

- **Goal**: Fix the Page feature per Kamran's hand-test (2026-12-29 21:44 EST): portable `\newpage` token, flat pages with no shadow panels, simple break removal.
- **Scope**: Exactly the three fixes below. No redesign, no new insert UI.
- **Assumptions / exclusions**: Page view is unpublished (launch held), so no migration or compatibility shim for `---` page breaks — clean switch. Presentation mode slide splitting on `---` is unchanged.
- **Confirmed paraphrase**: Kamran: "Use \newpage as the token instead of three - characters as the page divider as it is more portable"; "there should be no shadows, this feature is supposed to look flat"; "Have a simple way to remove the page breaks. Backspace is a workable way right now"; "Do a straightforward fix".

## Approaches considered

- **Option 1**: Dedicated `pageBreak` atom node with its own markdown tokenizer. Cleaner node semantics, but touches schema parity, export walker, block commands and syntax registry.
- **Option 2**: Paragraph-token: a top-level paragraph containing only `\newpage` is the break. Round-trips byte-faithfully with zero schema change; layout/export/key handling key on the shared token test in `src/shared/pageView.ts`.
- **Chosen**: Option 2 — straightforward fix, smallest blast radius. A marked or longer paragraph mentioning the token is ordinary text.

## Problem

Spec 245 split pages on `---`, which is also a thematic divider and the presentation slide divider, and rendered page edges with side shadows plus rounded panel bands above/below dividers. Kamran's hand-test screenshot shows nested shadowed panels; the feature must look flat, and the divider token must be portable (`\newpage`, Pandoc/LaTeX convention).

## User scenarios

- As a writer, I type `\newpage` on its own line so the next content starts a new numbered page in the editor and in Word/PDF export.
- As a writer, I use `---` for a section divider inside a page without splitting the page.
- As a writer, I press Backspace at the start of a page to remove its break and merge pages; Undo restores it.
- As a reader, pages look flat: hairline edges, a flat gap and a Page N label, no shadow panels.

## Requirements

- **FR-001**: A top-level paragraph containing only `\newpage` starts a new page in Page view; leading breaks never create page 0; consecutive/trailing breaks keep empty authored pages in the editor.
- **FR-002**: `---`/`***`/`___` render as ordinary dividers inside a page in Page view; presentation mode slide splitting is unchanged.
- **FR-003**: The token round-trips byte-faithfully through open/edit/save.
- **FR-004**: Word and PDF export break pages at the token (no literal `\newpage` text in output), collapsing leading/trailing/consecutive breaks; Word footer numbers still follow the Page view switch.
- **FR-005**: Page rendering is flat: no box shadows or panel bands on pages, breaks or empty pages; hairline borders, flat gap and Page N label only.
- **FR-006**: Backspace at page start (or with the break selected) removes the break and merges pages without corrupting page text; Delete at the previous page end does the same; Undo restores the break exactly.
- **FR-007**: Docs/help text teaches `\newpage` for pages, not `---`.

## Clarifications

- Export breaks apply even when `page-view: false` (authored portable token); only Word footer numbers follow the switch.
- No slash/block insert command exists for page breaks today; typing the token is the affordance for this fix (residual).

## Acceptance criteria

- **AC-001** (FR-001, FR-002, FR-005): Editor test + viewed Electron screenshot: multi-page `\newpage` document shows flat numbered pages with no shadow panels; a `---` inside a page does not split it.
- **AC-002** (FR-003): Production-pipeline round-trip test saves `\newpage` byte-faithfully.
- **AC-003** (FR-004): Export tests: split at token, rules stay rules, DOCX OOXML has page breaks and no literal token, PDF break CSS present.
- **AC-004** (FR-006): Editor tests: Backspace merges and Undo restores; Delete merges.
- **AC-005** (FR-007): Docs pages updated; lint:docs passes.
- **AC-006** (FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007): Focused tests plus full gate on the merged tree pass.

## Out of scope

- Slash/block insert command for page breaks (residual).
- Fixed paper-size pagination, PDF footer numbers, presentation divider changes.

## Testing

- Layer: Jest editor/feature/integration tests for behaviour; Electron screenshot for visual proof; full gate for regression.
- Proof: `npx jest src/__tests__/features/pageView.test.tsx src/__tests__/features/pageViewExport.test.ts src/__tests__/integration/flowRoundTripFixture.test.ts`, then `npm run gate`.
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `src/shared/pageView.ts` | Token constant and break-node test |
| `src/webview/core/pageViewPlugin.ts` | Layout, decorations, Backspace/Delete removal |
| `src/webview/features/pageView.css` | Flat page rendering |
| `src/features/pageViewExport.ts` | Export splitting at token |
| `src/features/documentExport.ts` | Always honour authored breaks in export |
| `src/features/exportStyles.ts` | PDF break CSS always present |
| `src/__tests__/features/pageView.test.tsx` | Layout/editor/removal tests |
| `src/__tests__/features/pageViewExport.test.ts` | Export tests |
| `src/__tests__/integration/flowRoundTripFixture.test.ts` | Token round-trip |
| `docs/site/02.writing/01.writing.md` | Page view docs |
| `docs/site/06.integrations/01.git-and-export.md` | Export docs |
