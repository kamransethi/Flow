# Feature Specification: page-view

**Spec**: `245-page-view` (renumbered from provisional 242 at finish)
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
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: opt-in page view and matching Word/PDF export for authored page breaks in Markdown.
- **Scope**: top-level horizontal rules (`---`, `***`, `___`) split authored pages; pages stack at content height; one toggle controls page view and export.
- **Assumptions / exclusions**: no fixed A4/Letter geometry, no automatic pagination, no new PDF dependency, only top-level rules split; nested rules stay ordinary `<hr>`.
- **Confirmed paraphrase**: Kamran approved the simpler version (short/tall pages fine, reuse presentation divider logic, PDF page numbers may be omitted if hard).

## Approaches considered

- **Opt-in switch**:
  - **Option 1**: frontmatter `page-view: true` plus a View toolbar toggle that writes/deletes it. Export reads the same frontmatter.
  - **Option 2**: global setting for all documents.
  - **Chosen**: Option 1 — per-document opt-in survives reloads/sessions, changes only the one frontmatter key, and gives export the same switch at export time.
- **Rendering**:
  - **Option 1**: ProseMirror node/widget decorations like presentation mode, styling existing top-level nodes as page slices.
  - **Option 2**: fixed-size CSS paged media or DOM rewriting.
  - **Chosen**: Option 1 — reuses `isPresentationSlideBoundary("hr", ...)` and the decoration approach; no DOM mutation, editing and undo stay native.
- **Toggle off**: delete the `page-view` key (byte-preserving `deleteFrontmatterField`) so toggling off restores the original bytes.
- **PDF numbers**: ship page breaks without page numbers; Chrome `--print-to-pdf` cannot add margin-box numbers without a new dependency/DevTools protocol (recorded residual).
- **Toolbar placement**: `view.pageView` in the right-hand View cluster beside Present, toggle state from `body.page-view-active`.

## Problem

Long Markdown notes need an authored page layout for printing and Word/PDF export. Presentation mode splits on the same rules but only shows one slide at a time and hides the editor.

## User scenarios

- A user adds `page-view: true` (or clicks the Page view toggle) and sees every authored page stacked on the desk with page labels.
- A user turns page view off and gets the continuous editor card back with the file bytes unchanged except the removed frontmatter key.
- A user deletes the divider at the top of page 2 with Backspace and pages merge; Undo restores the divider and pages.
- A user exports to Word and gets one Word page per authored page with footer page numbers and no blank pages.
- A user exports to PDF and gets page breaks between authored pages.

## Requirements

- **FR-001**: Each top-level Markdown horizontal rule with content before it starts a new page; a rule at document start never creates page 0. Consecutive rules create an empty authored page; content-height pages only.
- **FR-002**: Page view is opt-in through frontmatter `page-view: true` and a View toolbar toggle next to Present that reads/writes/deletes that key without rewriting other file bytes.
- **FR-003**: Page view stacks pages, renders each divider as a full-bleed desk band with page-edge shadow, labels each page (`Page N`), and leaves the continuous card untouched when off.
- **FR-004**: Page view and presentation are mutually exclusive; Focus mode can combine with page view.
- **FR-005**: Word export with `page-view: true` turns top-level dividers into page breaks, enables footer page numbers, and collapses leading/trailing/consecutive breaks so no blank pages appear.
- **FR-006**: PDF export with `page-view: true` adds `break-after: page` breaks for the same collapsed pages; no new PDF dependency.
- **FR-007**: Preview and export both reuse top-level divider logic; editor page numbers count authored pages (documented as potentially different from physical Word/PDF numbers).

## Clarifications

- None.

## Decisions

- Use frontmatter `page-view: true` as the switch, with a View toolbar toggle beside Present writing/deleting only that key (option 1 over a global setting).
- Turning the toggle off deletes the key with the byte-preserving frontmatter editor so the rest of the file stays byte-identical.
- Editor rendering uses ProseMirror node/widget decorations (like presentation mode) rather than DOM rewriting; the divider stays a real editable node for Backspace and Undo.
- PDF export ships page breaks without page numbers: Chrome `--print-to-pdf` has no margin-box page number option without a new dependency/DevTools protocol.
- Leading dividers are hidden and never create page 0; consecutive dividers render a visible empty authored page in the editor but collapse to one break in export.
- Renumbered from provisional spec 242 to 245 at finish because another lane took 242.

## Acceptance criteria

- **AC-001** (FR-001, FR-003): Two dividers render three stacked pages labelled Page 1–3, no page 0 for a leading divider, and a visible empty page for consecutive dividers; verified by Jest editor test and light/dark Playwright screenshots if feasible.
- **AC-002** (FR-002): Toggle on writes `page-view: true`; toggle off deletes the key; a byte-preservation test proves only that key changes.
- **AC-003** (FR-001, FR-003): Deleting the divider at the top of page 2 merges pages and Undo restores them.
- **AC-004** (FR-004): Entering presentation hides page view styling and exiting restores it; Focus mode keeps page view.
- **AC-005** (FR-005): Word export of a 3-page fixture plus leading/consecutive/trailing divider fixtures yields no blank pages and footer page numbers enabled.
- **AC-006** (FR-006): PDF export adds break-after page CSS and page-break markup; no-divider/off export HTML is unchanged.
- **AC-007** (FR-007, FR-002): Presentation mode tests remain green; page view off leaves no decorations and no export change.

## Out of scope

- Fixed A4/Letter page geometry or automatic pagination.
- PDF footer page numbers (needs a new dependency or DevTools protocol; documented).
- Nested dividers inside quotes/lists/tables.

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?` — pure/Jest for page plan, feature event wiring, decoration DOM, export markup/OOXML; Playwright for screenshots/layout if feasible.
- Proof: `src/__tests__/features/pageView.test.tsx`, `src/__tests__/features/pageViewExport.test.ts`, `src/__tests__/integration/docx-export-fidelity.test.ts`, focused toolbar tests, `npm run build:debug`, `npm run lint:all` (all green).
- Full `npm run gate` on the merged branch: passed all required levels (`build:debug`, `lint:all`, Jest, Playwright `@smoke`, E2E `@smoke`, `test:visual`).
- Residual: light/dark Playwright screenshots were not captured (no page-view harness entry); CSS/decoration DOM behavior is covered by Jest, Playwright layout tests and the production build.

## Files

| File                                                                                                                      | Role                                                           |
| ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `src/shared/pageView.ts`                                                                                                  | Frontmatter page-view helper.                                  |
| `src/webview/features/pageView.ts`                                                                                        | Decoration plugin, page plan, feature lifecycle/toggle events. |
| `src/webview/features/pageView.css`                                                                                       | Stacked page layout styles.                                    |
| `src/webview/core/appCommands.ts`                                                                                         | `view.pageView` command.                                       |
| `src/webview/toolbar/toolbarGroups.ts`                                                                                    | Toolbar button beside Present.                                 |
| `src/webview/core/extensionEventBus.ts`, `src/webview/core/frontmatterService.ts`, `src/webview/features/presentation.ts` | Frontmatter/presentation event wiring and plugin composition.  |
| `src/features/pageViewExport.ts`                                                                                          | Export page splitting/markup helpers.                          |
| `src/webview/core/pageViewPlugin.ts`                                                                                      | ProseMirror decoration plugin and page plan.                   |
| `src/features/documentExport.ts`, `src/features/exportStyles.ts`                                                          | Word/PDF page breaks and footer options.                       |


## Amendment 2026-12-29 — default-on + automatic pagination (hand-test escape)

- **Escape**: Kamran hand-tested on Mac and found page view disabled with no pagination on README. Root cause was by-design in the original spec, not a rendering bug: README has no frontmatter (opt-in off) and no top-level `---` dividers (even toggled on it was a single page). The opt-in/authored-only assumptions above are superseded.
- **Default state**: page view is ON by default for every document, including no-frontmatter documents; only explicit `page-view: false` opts out. Opening a document never writes the key. Toggle off writes `page-view: false`; toggle on removes the key (original bytes restored). No new VS Code setting; the per-document frontmatter switch remains the only control.
- **Automatic pagination**: long divider-free runs paginate by estimated block height (`PAGE_VIEW_PAGE_BUDGET` = 52 line units in `src/webview/core/pageViewPlugin.ts`); a heading in the last ~28% of a page starts the next page; authored dividers still force breaks and reset the budget; one oversized block stays a tall page. Pages remain content-height, not fixed A4/Letter.
- **Export**: follows the same default-on switch (authored dividers become Word/PDF page breaks, Word footer numbers on) unless `page-view: false`; automatic editor pages reflow naturally in export rather than becoming forced breaks, so editor labels can differ from physical export pages.
- **Journey AC**: open README (no frontmatter, no dividers) in a clean/default state -> stacked numbered pages visible without touching the toggle; toggle off -> continuous card and `page-view: false` written; toggle on -> pages back and key removed. Regression: `src/__tests__/features/pageView.test.tsx` (default-on switch, auto-pagination layout + editor, toggle byte restore). Visual Electron evidence: narrow + long README screenshots viewed by Pepper (see handoff `harness/state/handoffs/2026-12-29-page-view-default-pagination.md`).
