# Implementation Plan: sheet-first

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-27
**Status**: Draft for approval; implementation starts only after the owner approves this plan and the decision gates in [spec.md](spec.md).

## Approach

Build four slim slices, each independently testable and gated, reusing existing Flow primitives:

1. **Engine typing + provenance**: extend the graph index in place with raw/typed property fields and `links.property_key`; bump the graph schema version so the existing reparse path backfills notes; keep legacy string maps for existing MCP/LM readers.
2. **Sheet generation + presets**: add a Flow Sheets webview entry inside the existing `src/webview/spreadsheet-panel` area and a host handler in `src/editor/handlers/`; the host sends a compact typed snapshot from the graph index, and the webview generates an ephemeral IronCalc `0.9.1` `Model` with default + discovered columns, freeze panes, formula-rule conditional formatting and the six-preset bar.
3. **Mapped-cell writeback**: add a typed mapped-property writer in `src/core/graph/` over `editFrontmatterField` + `updateNoteContent`; the panel uses a Flow-owned overlay editor/dropdown for mapped cells, sends typed cell changes to the host, shows validation reverts, disk-conflict stops, undo and a plain-word bulk summary.
4. **Polish**: shared Flow chrome/theme/status bar, accessibility and non-colour cues, narrow split layout, labelled snapshot export, ADR, docs and performance/visual regression checks.

Recommended paths below assume the recommended answers to D1-D5; if the owner chooses another option, update this plan and the affected acceptance criteria before coding.

## Architecture and contracts

- **Layers**: core graph indexing/query/writer stays VS Code-free in `src/core/graph/`; VS Code panel/host orchestration lives in `src/editor/handlers/` and `src/features/`; shared message names and payload types live in `src/shared/messageTypes.ts` and `src/shared/payloads/`; webview code stays DOM/wasm only in `src/webview/spreadsheet-panel/`. No new `src/` directories are needed.
- **Storage**:
  - `properties` additions (live SQL and graph JSON): raw text, kind, typed JSON value, plus a per-document frontmatter parse marker. Keep `properties: Record<string, string>` in `GraphDocument` for compatibility; add an optional typed map beside it. `GRAPH_SCHEMA_VERSION` advances so existing docs reparse.
  - `links.property_key TEXT NOT NULL DEFAULT ''` with `CREATE INDEX idx_links_property_key ON links(property_key, resolved_id)`; graph JSON outgoing links gain optional `propertyKey`. Indexer maps frontmatter key ranges (single, flow array, block sequence) to WIKI link records.
- **Sheet snapshot message**: webview sends `sheetReady`; host replies `sheetSnapshot` with columns (key, label, kind, editable, options, width), rows (path, title, mtime, typed values), identity (`me` or null) and generated timestamp. Compact columnar/array payload for 10k rows; no file bytes, no saved workbook.
- **Panel chrome**: use `webviewHtml` from `src/editor/webviewShell.ts`, shared `PanelShell`/Flow status bar/theme/chrome bridge, and the shared Flow components; add the new webview entry to `scripts/build-webview.js`, `knip.json`, and the covered-surface classification in `src/__tests__/architecture/webviewSurfaceChrome.test.ts`.
- **IronCalc model**: webview imports `@ironcalc/workbook` and builds `Model` directly from the snapshot (same pattern as `useIronCalcModel`, no CSV bridge as source of truth). Dates use `setUserInput` as a date serial plus `yyyy-mm-dd` number format; booleans use `TRUE`/`FALSE`; arrays join with a readable separator; objects show a compact readable label and stay read-only in MVP. Formula/derived columns are rendered visually distinct and never mapped.
- **Preset + sort state**: presets are pure filter functions in a shared module; Team is default. Per D2, sorting regenerates the ephemeral model from the snapshot-sorted rows (sort selector in Flow's thin toolbar, not canvas headers). No native AutoFilter is claimed; presets cover the thin bar in MVP.
- **Mapped-cell editing (D1 recommended)**: render IronCalc read-only (`canEdit={false}` or guarded plus overlay) and place an accessible Flow overlay editor/dropdown over the selected mapped cell. The overlay owns keyboard entry/exit, type validation and allowed values, and sends one typed cell change per edit; native IronCalc inline editing and row deletion are not exposed to users. If the owner prefers inline editing, the same host write contract applies and the panel captures changed cells by snapshot diff.
- **Writeback contract**: webview sends `sheetApply` with changes `{notePath, key, value, expectedMtime}`. Host validates kind/options, reads the note, applies `editFrontmatterField`, writes atomically through `updateNoteContent` with `expectedMtime`, returns per-cell `{ok, conflict, invalid, error, mtimeMs}` plus a summary. On conflict that note is untouched and its external change stays. Host keeps a per-panel in-memory undo stack of exact prior bytes and mtimes; `sheetUndo` restores through the same guarded writer. After writes, the host refreshes the changed notes through the existing graph indexing path and posts a refreshed snapshot or updated rows.
- **Open note / export**: title cell selection maps row -> snapshot path and sends a typed open-note intent handled by existing Flow open-note commands. Snapshot export builds labelled CSV in the webview/host download path; filename and first line state it is a snapshot and not source of truth.
- **Identity (D5 recommended)**: one sheet identity setting (with the existing git `user.name` helper) echoed in the snapshot; exact normalised match against owner/assignee. Empty identity -> `me: null`, panel opens Team and Mine shows the explanation. Commit authors never enter the row snapshot as ownership; no `people.yaml` in MVP.

## Files and layers

| Area | Files / existing patterns | Test layer |
| --- | --- | --- |
| Typed properties + schema | `src/core/graph/indexer.ts`, `types.ts`, `engineTypes.ts`, `sqlEngine.ts`, `graphJsonCodec.ts`, `database.ts` | Jest engine tests (`src/__tests__/core/graph/`, `src/__tests__/features/flow/`) |
| Typed queries + provenance | `src/core/graph/queries/workspace.ts` + new query module in `src/core/graph/queries/` | Jest query tests with fixtures for all six property keys |
| Surgical writer + undo/conflict primitives | `src/core/graph/writeTools.ts` (keep existing string tool), new typed writer module in `src/core/graph/`, `noteContent.ts`, `frontmatterLines.ts`, `src/shared/frontmatterUtils.ts` | Jest temp-git and temp-workspace tests; real `git diff -U0` assertion |
| Sheet host | new sheet handler file under `src/editor/handlers/`, `src/editor/xlsx/spreadsheetPanelHtml.ts` or a sibling HTML builder using `webviewHtml`, `src/editor/flowPanel.ts`, `src/features/` command/activator, `package.json`/`package.nls.json` command if needed | Jest handler tests + Playwright harness |
| Sheet webview | `src/webview/spreadsheet-panel/` new entry + model builder + overlay editor + preset/sort bar + snapshot export; `src/webview/spreadsheet-panel/*.css` using design tokens | Playwright browser tests, visual/perf tests, accessibility checks |
| Shared contracts | `src/shared/messageTypes.ts`, new payload file in `src/shared/payloads/` | `npm run lint:message-contracts`, `npm run lint:lm-tools` if catalog changes (not expected) |
| Identity setting (if D5 A) | `src/config/settingsRegistry.ts`, `src/config/extensionConfig.ts`, generated schema via `npm run generate:settings-schema` | settings parity lint + handler tests |
| Docs/decision | new ADR via `npm run adr:new` for typed properties + property_key + ephemeral sheet contract; update docs site only if needed | `npm run lint:docs`, `npm run lint:adr-catalog`, `npm run lint:specs` |

## Slices and sequencing

- **Slice 1 (engine)**: schema/types/indexer/codec/query/writer primitives first; no UI yet. Gate with focused Jest, then full gate after commit.
- **Slice 2 (sheet)**: host snapshot + panel generation + presets + conditional formatting + title click + 10k Playwright timing; add whole-surface chrome/theme classification and shared status bar tests. Depends on slice 1.
- **Slice 3 (writeback)**: overlay editor, host apply validation/conflict/undo/summary, index refresh, snapshot export. Depends on slices 1-2.
- **Slice 4 (polish)**: accessibility, narrow split layout, light/dark visual checks, docs/ADR, cost/acceptance artifacts. Each slice keeps its own tasks and checks; gate after every committed slice if implemented across separate sessions.

## Risks and out of scope

- **Missing native IronCalc controls**: sort/AutoFilter/data-validation/per-cell callback stay Flow-side; avoid promising native spreadsheet chrome that `0.9.1` lacks. Formula `CellIs` text rules were unreliable in the probe; use formula rules and test them.
- **Snapshot payload and generation**: 10k x 11 cells is roughly 1-3 MB of structured data; measure postMessage and generation in Playwright (probe baseline about 1.3 s ready, 0.5 s generation). If payload grows beyond the budget, trim discovered-column defaults or page-by-preset only after profiling; do not add a second storage format.
- **Storage migration**: schema bump reparses notes; existing graph JSON without typed data must not break MCP/CLI readers. Keep legacy string map; never write placeholder typed values for unparseable YAML.
- **Writeback safety**: only mapped columns may write; per-note mtime conflicts stop writes; undo must preserve exact bytes. Do not reuse full-file rewrite helpers for mapped edits. Bulk operations must report partial outcomes honestly.
- **Chrome and theme invariants**: a new webview build entry is covered by the whole-change rule; include Flow theme init, shared Flow status bar and shared chrome bridge from the first slice 2 commit or its architecture test will fail. All colours/spaces/sizes use design tokens and cascade layers.
- **Accessibility**: canvas grids are hard to read with a screen reader; the Flow overlay editor and preset/sort controls need real accessible names and keyboard paths, and status must have text/symbol cues beyond colour.
- **Out of scope**: saved workbook, multi-sheet, charts/images/pivots/macros, formula editing, row deletion, `.flow/people.yaml` now, generic column AutoFilter builder, release/publish or credential work.
- **Decision gates**: D1-D5 in [spec.md](spec.md) change the overlay, sort, people-file, title and identity implementation; confirm them before the corresponding slice starts.
