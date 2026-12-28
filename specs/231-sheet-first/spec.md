# Feature Specification: sheet-first

**Spec**: `231-sheet-first`
**Mockup**: `(manual)`
**Created**: 2026-12-27
**Status**: Implemented (2026-12-28)
**Workflow**: spec-kit

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Decision gates
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: Give product owners a sheet-first view of their Flow knowledge base: an ephemeral IronCalc worksheet generated from the Knowledge Graph index, with typed property values, link provenance, thin preset filters, and safe mapped-cell writeback to the notes that remain the source of truth.
- **Scope**: Four implementation slices, in order: (1) engine typing and link provenance, (2) sheet generation and presets, (3) mapped-cell writeback, (4) polish (accessibility, narrow split layout, plain-word summary, docs/tests). The spike evidence that supports this spec is in [spike-report.md](spike-report.md).
- **Assumptions / exclusions**: Sheet-first is chosen over custom Bases/Views. Notes and frontmatter stay the source of truth; a saved workbook is never a second truth. The sheet is an IronCalc `0.9.1` ephemeral view. Product-owner audience is spreadsheet-fluent, so the grid can feel familiar while the labels stay plain. No new external dependency is expected. No credentials or environment files are read or committed. This spec stops at approval; no MVP production code starts before the owner confirms the plan and answers the decision gates.
- **Confirmed paraphrase**: Kamran approved the sheet-first spike on 2026-12-27 21:35 EST: sheet-first over custom Bases/Views; ephemeral generated IronCalc worksheet from the Knowledge Graph index; notes/frontmatter remain source of truth; thin preset bar Mine / Needs my decision / Blocked / Due this week / Unassigned / Team. Answer the six spike questions with evidence, deliver a spike report plus MVP spec/plan/tasks, throwaway code only in a worktree if needed, stop at plan approval before MVP implementation, follow the Flow harness (fact-check, card questioning, serial gate/finish), and do not make radical risky changes. Owner-only decisions, scope expansion, spending/model changes and publish/release require reporting and explicit approval.

## Approaches considered

- **Option 1 - Saved IronCalc workbook or sidecar `.xlsx`**: familiar sheet editing, but creates a second truth that drifts from notes; rejected by the product decision.
- **Option 2 - Custom Bases/Views table**: tailored UI, but less spreadsheet-fluent and rebuilds sorting/filtering/formatting already proven by IronCalc; rejected by the product decision.
- **Option 3 - Ephemeral generated IronCalc sheet (chosen)**: rows are notes and cells come from the index every time; existing IronCalc `0.9.1` handles rendering, frozen panes, conditional formatting, undo and 10k-row performance. Missing IronCalc features (sort, AutoFilter, validation, per-cell capture) use explicit Flow fallbacks recorded in the decision gates.
- **Typed storage and link provenance**: coerce strings at read time (rejected: ambiguous arrays/objects, false-positive queries, no date/numeric ordering) versus raw + typed storage with a `property_key` on links (chosen; index is rebuilt from notes on schema bump).
- **Mapped writeback**: full-file rewrite or YAML re-dump (rejected: noisy diffs and byte loss) versus surgical typed frontmatter edits with atomic mtime-guarded writes (chosen; reuses `editFrontmatterField` and `updateNoteContent`).

## Problem

The Knowledge Graph index currently stores every frontmatter value as one string: numbers, booleans, arrays and objects lose their type; objects become `[object Object]`; malformed frontmatter silently becomes no properties; and queries only do substring filtering with no typed sort. Links do not record which frontmatter property produced them, so owner, assignee, decision owner, reviewers, watchers and blocked-by relationships cannot be distinguished. Product owners have no sheet view over the notes, and there is no safe way to write a mapped sheet cell back to frontmatter without a risk of overwriting external changes or creating a second source of truth.

## User scenarios

- As a product owner, I open Flow Sheets and see all workspace notes as rows with readable columns generated from the index, with typed dates, numbers and booleans, frozen headers and conditional formatting; I click Blocked and the view regenerates to blocked notes only.
- As a product owner, I set my identity once. Mine shows notes where I am owner or assignee; if Flow cannot resolve my identity, it opens Team rather than guessing. Last-committed-by never makes me an owner.
- As a product owner, I change a mapped Status or Priority cell through a controlled Flow editor/dropdown, see an invalid value revert to the previous value, and get a plain-language summary of what changed, what was skipped because the note changed on disk, and an Undo action that restores the exact file.
- As a product owner, I export a clearly labelled snapshot CSV for a meeting; the snapshot never writes to notes and is never loaded back as source of truth. Formula/derived columns and row delete are read-only or disabled in the sheet.

## Requirements

### Slice 1 - Engine typing and provenance

- **FR-001**: The Knowledge Graph index stores each frontmatter property with its raw source text, a typed kind (`string`, `number`, `boolean`, `date`, `array`, `object`, `null`, `unparseable`) and a typed JSON value, while keeping the existing string `properties` map readable for current MCP/LM consumers.
- **FR-002**: A `GRAPH_SCHEMA_VERSION` bump backfills typed properties by reparsing notes from disk. Legacy string-only snapshots remain readable with an explicit legacy marker and are never silently coerced. Malformed YAML frontmatter records an unparseable marker on the note instead of producing zero properties with no explanation.
- **FR-003**: Typed query helpers sort and filter by real type (numeric, date, boolean, string) with deterministic ordering for arrays/objects; a filter for value `1` does not match `10`, and dates sort chronologically rather than lexically.
- **FR-004**: Every wikilink found in a frontmatter property carries that property's key in `links.property_key` (including single value, array items and multi-line values), distinguishing `owner`, `assignee`, `decision_owner`, `reviewers`, `watchers` and `blocked_by`; body/markdown links carry an empty key; a property-key index supports edge queries.
- **FR-005**: The typed properties and `property_key` round-trip through the live SQL store and persisted graph JSON without breaking existing readers that expect the legacy string property map; a graph saved before the change reparses cleanly on load.

### Slice 2 - Sheet generation and presets

- **FR-006**: Flow provides a sheet panel that generates an ephemeral IronCalc `0.9.1` worksheet from the index on open and on preset change: rows are notes, cells are typed from the index (numbers as numbers, booleans as booleans, dates formatted `yyyy-mm-dd`, arrays as readable labels), columns are a small default set followed by discovered properties, and no workbook file is saved as a second source of truth.
- **FR-007**: The panel has a thin preset bar with exactly Team, Mine, Needs my decision, Blocked, Due this week and Unassigned; the active preset is visible, Team is the default, and switching a preset filters and regenerates rows from the index without altering notes.
- **FR-008**: Mine matches only the configured identity against owner/assignee values using exact normalised matching (wikilink and alias stripped, case-insensitive); reviewers/watchers do not make a note Mine. When identity is unresolved, the panel opens on Team and Mine shows an explanatory empty state rather than guessing. Last-committed-by is activity only and never ownership; `.flow/people.yaml` is not required for MVP.
- **FR-009**: Sheet visual presets use IronCalc conditional formatting with formula rules (status Blocked/Done, unassigned, high priority), frozen header row and Title column, sensible column widths, and non-colour cues (text, bold, or symbol) so status is never conveyed by colour alone.
- **FR-010**: Clicking a Title cell opens the mapped note in Flow; Title is read-only by default and never renames a file. The mapping from selected cell to note path is deterministic and covered by a test.

### Slice 3 - Mapped-cell writeback

- **FR-011**: Data-loss contract: only mapped cells for editable properties can be written; derived/formula columns are read-only; row delete is disabled in-sheet; no sheet action deletes or creates notes; an Export snapshot action is clearly labelled as a snapshot and never writes to notes or becomes source of truth.
- **FR-012**: Mapped-cell writeback uses a surgical typed set-property writer that updates only the target property's YAML line(s), preserves all other bytes/comments/order/line endings/BOM, validates the typed value, and writes atomically.
- **FR-013**: Invalid values for a mapped cell (wrong kind, disallowed option, malformed YAML result) are rejected before or during write, the cell reverts to the value from the index, the note is unchanged, and the reason is shown in plain words.
- **FR-014**: Writeback checks the note's expected mtime from the sheet snapshot; if the note changed on disk, that note's write stops with no bytes written, the external change is preserved, and the summary reports a conflict with a reload action.
- **FR-015**: Undo in the panel restores the exact previous file bytes for the last applied mapped write (or batch) through the same guarded writer; undo never touches derived cells and leaves `git diff` clean when the sheet returns to its snapshot state.
- **FR-016**: After a writeback attempt the panel shows a plain-language bulk summary: notes changed, cells updated, invalid values reverted, conflicts stopped and any errors, without technical jargon.

### Slice 4 - Polish

- **FR-017**: The sheet surface meets Flow UI standards: shared Flow theme and status bar/chrome, light and dark themes, keyboard-reachable preset bar and cell editors with accessible names, visible focus, non-colour cues, and a layout that remains usable in a narrow split editor (desktop and narrow width) without hiding essential controls.

## Clarifications

- The spike report records the verified `0.9.1` gaps: no native sort, AutoFilter, data-validation dropdown or per-cell change callback; formula `CellIs` text rules did not apply styling while formula rules did; links are External/Internal only. The decision gates below record the proposed fallbacks for owner approval.
- No other product clarification is open; failed checks or missing gate answers stop implementation and are reported back to the owner.

## Decision gates

Kamran approved all five recommended decisions on 2026-12-27 23:24 EST (D1 Flow-owned overlay/read-only grid, D2 sort by regenerating, D3 `people.yaml` later, D4 Title read-only opens note, D5 dedicated sheet identity setting with the git-name helper). The approved recommendations are implemented as listed below.

1. **D1 - Dropdown / mapped-cell editing approach**: (recommended) Flow-owned overlay editor/dropdown for mapped cells, with the IronCalc grid read-only so derived/formula cells can never be edited and only mapped cells can write; alternative: allow native IronCalc inline edits and validate/revert from snapshot diff. The overlay also supplies per-cell capture directly.
2. **D2 - Sort approach**: (recommended) regenerate the ephemeral sheet sorted from the typed index; alternative: read-only `SORT` formula spill view; native in-place IronCalc sort does not exist in `0.9.1`.
3. **D3 - `people.yaml` now or later**: (recommended) later; MVP uses one explicit identity with exact owner/assignee matching and defaults unresolved identity to Team. Introduce `.flow/people.yaml` only if aliases/team mapping become necessary.
4. **D4 - Title rename read-only or editable**: (recommended) read-only Title cell that opens the note; alternative: edit the frontmatter `title` property (not the file name) as a mapped cell, clearly labelled.
5. **D5 - Identity source**: (recommended) a dedicated sheet identity setting with the existing `Use git user.name` helper; alternative: reuse the existing `review.commentAuthor` setting. Either way unresolved identity defaults to Team.

## Acceptance criteria

- **AC-001** (FR-001): Indexer tests feed number, boolean, ISO date, array, object, null and malformed YAML values and assert raw text, typed kind/value and the compatibility string map.
- **AC-002** (FR-002): A schema-bump test reparses a temp workspace, a legacy graph fixture loads with a legacy marker, and malformed frontmatter produces an unparseable marker.
- **AC-003** (FR-003): Query tests assert numeric order `1,2,10`, chronological date order, boolean filtering, exact/typed value match (no `1` matching `10`) and deterministic array/object ordering.
- **AC-004** (FR-004): A fixture with owner/assignee/decision_owner/reviewers/watchers/blocked_by links plus a body link asserts each link's `property_key`, that property-key queries return the right sources, and that the property-key index exists.
- **AC-005** (FR-005): Persist/reload tests round-trip typed properties and `property_key`, and a legacy reader test proves the old string property map still reads.
- **AC-006** (FR-006): Playwright test loads a 10,000-note index into the sheet panel, asserts typed cells/default+discovered columns, no workbook file write, and records load/generation timings within the agreed budget (probe baseline: about 1.3 s load, about 0.5 s full generation).
- **AC-007** (FR-007): Playwright/Jest tests cover all six preset definitions, active state, Team default, row counts, and that switching presets never posts a write message.
- **AC-008** (FR-008): Identity tests cover wikilink/plain/array owner and assignee matches, reviewer non-match, unresolved identity defaulting to Team, and a git-commit-author fixture that does not affect ownership.
- **AC-009** (FR-009): Playwright/visual check shows formula-rule conditional formatting, frozen header and Title column, column widths in light and dark themes, and a non-colour cue assertion for each status/unassigned state.
- **AC-010** (FR-010): Clicking a Title cell in the panel sends an open-note message with the expected path; attempting an edit on Title does not change the note or rename a file.
- **AC-011** (FR-011): Contract tests try to edit a derived/formula column, delete a row, and export a snapshot; only mapped edits are accepted, row delete is disabled/rejected, and the export is labelled and leaves notes byte-identical.
- **AC-012** (FR-012): Real temp-git test writes one typed cell and asserts a one-line Git diff limited to that property line, with comments/EOL/BOM/other bytes preserved; a second write to another property behaves the same.
- **AC-013** (FR-013): Invalid kind/option tests assert rejection, cell revert to index value, unchanged file bytes and a plain-word reason.
- **AC-014** (FR-014): A test performs an external edit between snapshot and write; the write stops, the external edit is intact, and the summary lists the conflict.
- **AC-015** (FR-015): Undo test restores exact previous bytes and produces an empty `git diff`; derived cells are never touched.
- **AC-016** (FR-016): A mixed bulk test with valid, invalid and conflicted cells asserts the summary counts and plain-language labels for each outcome.
- **AC-017** (FR-017): Playwright accessibility and narrow-viewport checks cover keyboard reachability, accessible names, focus visibility, light/dark theme, shared Flow chrome/status bar, non-colour cues and usable controls in a narrow split width; the accessibility checklist is recorded in the review.

## Out of scope

- Saved workbook or sidecar `.xlsx` as a second source of truth; multi-sheet workbooks; charts, images, pivot tables and macros.
- Replacing IronCalc with a custom grid renderer; native in-place sorting/AutoFilter/data-validation controls if IronCalc does not provide them.
- Editing formula/derived cells, row deletion or note creation from the sheet, file rename from the Title cell, or formula editing.
- `.flow/people.yaml` now (deferred; decision gate D3), teams/groups management, cloud sync, publishing or release work.
- Changes to `.github/workflows/`, credential reads, or production code before the owner approves this plan and the decision gates.

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?`
- Engine/provenance: Jest tests for `src/core/graph/indexer.ts`, `src/core/graph/graphJsonCodec.ts`, `src/core/graph/sqlEngine.ts`, `src/core/graph/queries/`, and the surgical writer in `src/core/graph/`; AC-001 to AC-005, AC-012 to AC-016.
- Sheet panel and writeback host: Jest handler/message contract tests plus Playwright browser harness for real `@ironcalc/workbook` rendering, presets, 10k timing, title mapping, conditional formatting and narrow layout; AC-006 to AC-011, AC-017.
- Visual/theme and accessibility: Playwright smoke/visual checks and Flow accessibility checklist; AC-009, AC-017.
- Proof: run the focused Jest/Playwright files while building, then `npm run gate` before finishing; all ACs map to checked tests before the spec becomes `Implemented`.
- Evidence: retain the spike report and screenshots under `specs/231-sheet-first/evidence/`; keep implementation test output in the spec's verification notes, not in ignored build output.

## Files

Expected areas; exact file list is updated during implementation.

| Area | Role |
| --- | --- |
| `src/core/graph/indexer.ts`, `src/core/graph/types.ts`, `src/core/graph/engineTypes.ts`, `src/core/graph/sqlEngine.ts`, `src/core/graph/graphJsonCodec.ts` | raw + typed properties, schema bump/backfill, property_key link storage and serialization |
| `src/core/graph/queries/workspace.ts` or a new query module in `src/core/graph/queries/` | typed sort/filter helpers and provenance queries |
| `src/core/graph/writeTools.ts`, `src/core/graph/noteContent.ts`, `src/core/graph/frontmatterLines.ts`, `src/shared/frontmatterUtils.ts` | surgical typed mapped-property writer, validation, conflict and undo support |
| `src/webview/spreadsheet-panel/`, `src/editor/xlsx/spreadsheetPanelHtml.ts`, `src/editor/handlers/` | ephemeral sheet entry, preset bar, overlay editor, host messages and open-note/writeback handlers |
| `src/shared/messageTypes.ts`, `src/shared/payloads/` | typed sheet payloads and host/webview messages |
| `src/config/settingsRegistry.ts`, `src/config/extensionConfig.ts`, generated schema only via `npm run generate:settings-schema` | identity setting if D5 option A is approved |
| `src/__tests__/core/graph/`, `src/__tests__/webview/`, `src/__tests__/playwright/`, `src/__tests__/editor/handlers/` | focused Jest, handler, Playwright and visual/accessibility coverage |
| `docs/adr/` (next free ADR via `npm run adr:new`), `specs/231-sheet-first/` | storage/provenance/ephemeral-sheet decision record, evidence and verification notes |
