# Sheet-first spike evidence report

**Spec**: [spec.md](spec.md)
**Date**: 2026-12-27
**Status**: Spike complete; MVP implementation stops at plan approval
**Scope**: Throwaway probes only. No production source, dependency, message contract or schema changed. Representative probe code was removed from the worktree before commit; committed evidence is in this report and `specs/231-sheet-first/evidence/`.

## Verdict

Sheet-first is viable on the shipped IronCalc `0.9.1` panel with four explicit fallbacks: **regenerate for sort**, **regenerate for filter/AutoFilter**, **Flow-owned edit/dropdown overlay for validation and mapped-cell capture**, and **read-only derived/formula cells**. Rendering, typed cells, freeze panes, conditional formatting, title-to-note mapping, 10,000-row performance, surgical typed frontmatter writeback, undo, conflict stop and simple owner identity all have working evidence.

The four owner decision gates in [spec.md](spec.md) § Decision gates must be answered before MVP implementation starts.

## Q1 - Typed property values in the Knowledge Graph index

### What exists now (fact-checked)

- `src/core/graph/sqlEngine.ts` creates `properties(id, doc_id, key, value)` with `value TEXT NOT NULL`; there is no raw/typed pair, no kind column and no value index. `src/core/graph/types.ts` persists `properties: Record<string, string>`.
- `src/core/graph/indexer.ts` stringifies every YAML value with `String(value ?? "")` and lower-cases keys. Arrays become comma-joined text; objects become `[object Object]`; null becomes an empty string.
- js-yaml leaves an ISO date such as `2026-12-31` as a string, so the current index cannot distinguish a date-typed value from an ordinary date-shaped string.
- Malformed YAML makes `parseFrontmatter` return `{}`: the note gets zero properties and no marker says the frontmatter was unreadable.
- `flow_list_docs` in `src/core/graph/queries/workspace.ts` filters by case-insensitive substring and ignores any sort option; documents are returned in path order.

### Observed probe results

| Input in frontmatter | Raw YAML value seen by parser | Indexed `properties` value |
| --- | --- | --- |
| `priority: 3` | number `3` | `"3"` |
| `done: true` | boolean `true` | `"true"` |
| `due: 2026-12-31` | string `"2026-12-31"` | `"2026-12-31"` |
| `reviewers: [Alice, Bob]` | array | `"Alice,Bob"` |
| `meta: {area: eng, level: 2}` | object | `"[object Object]"` |
| `empty:` | null | `""` |
| `status: [unclosed` | parse failure | no properties, no marker |

Query probe on three notes with `priority` values `"10"`, `"2"`, `"1"`:

- Asking for `value: "1"` returned both `"10"` and `"1"` (false positive from substring matching).
- Passing `sort: "priority"` returned path order (`10`, `2`, `1`); lexical sort would be `1`, `10`, `2` instead of numeric `1`, `2`, `10`.

### Works / gaps / fallback

- **Works**: raw YAML is available during indexing; frontmatter is the source of truth, so the index is disposable.
- **Gaps**: no typed storage, no raw value snapshot, no unparseable marker, no typed sort/filter, 10k typed values would need coercion on every read.
- **MVP direction**: store both raw and typed values per property (`kind` = string | number | boolean | date | array | object | null | unparseable, typed JSON value, raw text) while keeping the existing string map for MCP/LM readers. Backfill by bumping `GRAPH_SCHEMA_VERSION` in `src/core/graph/graphJsonCodec.ts`, which already forces a full reparse from disk. Legacy string-only snapshots keep working with an explicit legacy marker and are never silently re-typed; malformed frontmatter records an unparseable marker instead of silently dropping properties. Typed query helpers sort/filter by real type; a date is a strict ISO date/datetime string recognised as kind `date` while its raw text stays untouched.

## Q2 - `links.property_key` provenance and property-key index

### What exists now (fact-checked)

- `links` table columns: `id, source_id, target_title, raw_target, link_type, fragment, alias, embedded, line_number, context, resolved_id`. There is no `property_key`.
- Indexes on `links`: source, resolved target, target title. There is no property-key index.
- `parseMarkdownFile` scans every wikilink in the whole file. Frontmatter links are emitted with target, line number and context only; body, frontmatter, owner and blocked-by links are indistinguishable as edges.

### Observed probe results

Parsing a note with `owner: "[[Alice]]"`, `reviewers: [Alice, Bob]`, `blocked_by: ["[[Note A]]", "[[Note B]]"]` and a body link to `[[Note A]]` produced four link records. All four had `target`, `lineNumber` and `context`; none had a property key. The `owner` edge at line 10 and the body link at line 17 looked the same to any query beyond context text.

### Query examples the MVP must support

```sql
-- Who is blocked by note X?
SELECT src.path
FROM links l
JOIN documents src ON src.id = l.source_id
JOIN documents tgt ON tgt.id = l.resolved_id
WHERE l.property_key = 'blocked_by' AND tgt.path = ?;

-- Notes where I am owner or assignee (when the value is a wikilink)
SELECT src.path
FROM links l
JOIN documents src ON src.id = l.source_id
WHERE l.property_key IN ('owner', 'assignee') AND l.target_title = ?;
```

`reviewers` and `watchers` arrays produce one link row per array entry, each carrying the same property key. `decision_owner`, `owner`, `assignee`, `reviewers`, `watchers` and `blocked_by` remain distinct. Body links and markdown links carry an empty property key.

### Works / gaps / fallback

- **Works**: the indexer already sees the whole frontmatter block and the raw file line numbers; the dangerous ambiguity is only the missing provenance tag.
- **Gaps**: no property-key column, no index, no mapping from a frontmatter line to its key, especially for multi-line arrays.
- **MVP direction**: add `links.property_key` (empty for body links), index `(property_key, resolved_id)`, emit optional `propertyKey` in graph JSON outgoing links, and resolve a link's frontmatter key from the line's YAML key (including multi-line sequences). Legacy graphs reparse under the bumped schema version; readers that omit `propertyKey` treat the edge as body-only.

## Q3 - IronCalc generated ephemeral worksheet from the index

### Prototype and evidence

A throwaway prototype (deleted before commit) generated an ephemeral IronCalc `0.9.1` workbook in Chromium from 10,000 synthetic notes using typed property values. It used the shipped `@ironcalc/workbook` component and wasm engine, with no saved workbook as a second source of truth.

Screenshots:

- [Team preset, 10,000 notes](evidence/prototype-team-10k.png)
- [Blocked preset, 2,500 notes](evidence/prototype-blocked-preset.png)

### What worked

- **Rows and columns**: rows are notes; columns were 6 defaults (`Title`, `Status`, `Priority`, `Due`, `Owner`, `Blocked by`) plus 5 discovered properties (`decision owner`, `done`, `estimate`, `reviewers`, `tags`), 11 columns and 110,000 cells.
- **Typed cells**: `setUserInput` produced number cells (type 1), boolean cells (type 4, displayed `TRUE`/`FALSE`), date serials with `yyyy-mm-dd` number format, and text cells (type 2). Array values rendered as joined labels (`"Alice, Bob"`). Dates need a numeric/date number format; without one a date serial displays as a number.
- **Presets**: the six-preset bar filtered the ephemeral view and regenerated the worksheet. No preset mutates notes.
- **Conditional formatting**: `addConditionalFormatting` with formula rules works (`getConditionalFormattingList` returned 4 rules in the prototype; Dxf fills and bold rendered). Text equality with a `CellIs` rule did **not** apply a style in the engine probe, while a `Formula` rule (`$B2="Blocked"`) did; use formula rules for text presets.
- **Freeze panes**: frozen header row and frozen Title column work and render.
- **Title click**: IronCalc links support only `External` and `Internal` targets and the workbook component exposes no cell-link callback. A Flow-side pointer-up handler read `getSelectedCell()` (`[column, row]`, zero-based) and mapped the selected row to its note path (the second sample note in the probe); this is the fallback for opening a note from a title cell.
- **Non-colour cue gap in prototype**: Blocked/Done carry text plus bold/fill, but blank Owner cells used fill alone. MVP must render an explicit text/symbol cue (for example `Unassigned`) rather than colour alone.

### Measurements from the prototype (Chromium, wasm)

- Initial 10,000-row Team sheet: page load to ready 1,265 ms; model generation 508.5 ms.
- Preset regeneration timings (rows shown / generation time):

| Preset | Rows | Generation time |
| --- | ---: | ---: |
| Team | 10,000 | 432.6 ms on re-click (508.5 ms initial) |
| Blocked | 2,500 | 94.4 ms |
| Mine | 2,000 | 74.6 ms |
| Needs my decision | 834 | 32.6 ms |
| Due this week | 1,072 | 45.0 ms |
| Unassigned | 2,000 | 82.8 ms |

## Q4 - Shipped IronCalc 0.9.1 panel verification

### Controls and API facts

- Shipped panel is `src/webview/spreadsheet-panel/SpreadsheetApp.tsx` with `@ironcalc/workbook` `0.9.1` and `@ironcalc/wasm` `0.9.1`.
- The wasm `Model` prototype exposes conditional formatting, freeze panes, links, undo/redo and `flushSendQueue`; it exposes **no** sort, AutoFilter or data-validation methods.
- The shipped panel toolbar has 38 buttons including Undo, Redo, formatting, Conditional formatting, Insert link, Download as PNG, Add sheet and regional settings. It has no Sort, Filter/AutoFilter or Data validation control.
- Right-clicking the grid showed only `Cut`, `Copy`, `Paste`, `Insert...`, `Delete...`.
- Formula functions `SORT` and `FILTER` exist and spill in the wasm engine, but they are read-only formula views, not in-place sheet sort or AutoFilter UI.
- Editing a cell in the shipped panel sent no per-cell message. Before Apply the only message was `flow.statusRequest`; after Apply the panel posted the whole serialized CSV/meta. `Ctrl+Z` with grid focus undid the edit and a later Apply posted the original value.
- The embedded grid (`src/webview/extensions/contentRenderers/ironCalcEmbed.tsx`) polls `Model.flushSendQueue()` only to maintain a dirty flag; the queue frame is opaque and is not documented as per-cell data.
- A snapshot-diff probe over 10,000 rows x 4 editable columns caught one changed cell in 72.2 ms (45 ms with no change). This is an acceptable fallback for per-cell capture when edits are applied as a batch; a Flow overlay edit path can capture exact cells directly.

### Performance evidence

Shipped panel, 10,000 rows x 8 columns (908,500 bytes CSV):

| Measurement | Result |
| --- | ---: |
| Page load to model ready | 750 ms wall (708 ms from page init) |
| Apply/Save round-trip (serialize CSV + meta) | 425 ms |
| Saved CSV length | 908,500 bytes (input preserved) |
| Command palette ready in small UI probe | 451 ms |

Wasm engine in Node (`@ironcalc/wasm`), 10,000 rows x 8 columns (80,000 cells):

| Phase | Time |
| --- | ---: |
| Create model | 37.8 ms |
| Fill 80,000 cells | 231.1 ms |
| Header styles, widths, freeze, 3 conditional rules | 24.8 ms |
| Evaluate | 1.8 ms |
| Serialize model bytes | 10.6 ms |
| Total generation | 310.1 ms |
| Serialized model size | 853,399 bytes |
| Baseline snapshot read (4 columns) | 60.7 ms |
| Snapshot diff, no changes | 44.9 ms |
| Snapshot diff, one edited cell | 72.2 ms |
| JS sort 10,000 rows | 23.6 ms |
| Sorted full regeneration | 383.1 ms |
| Filtered 2,500-row regeneration | 61.7 ms |

Screenshot of the shipped panel loaded with 10,000 rows: [shipped panel, 10,000 rows](evidence/shipped-panel-10k.png).

### Works / gaps / fallbacks

| Capability | Shipped 0.9.1 finding | Fallback for MVP |
| --- | --- | --- |
| In-place sort | Absent from API, toolbar and context menu; `SORT` formula only spills a view | Regenerate the ephemeral sheet sorted from the typed index (recommended; ~0.4 s for 10k, far less for presets) |
| AutoFilter | Absent; `FILTER` formula only spills | Preset/filter bar regenerates from the index (recommended); optional filter row state kept in memory only |
| Data-validation dropdown | Absent; no per-cell validation API and `canEdit` is whole-grid | Flow-owned overlay editor/dropdown for mapped cells (recommended); grid stays read-only for derived/formula cells |
| Per-cell change capture | No change callback; only whole-model serialization or opaque diff queue | Overlay captures exact cell edits (recommended); fallback is snapshot diff on Apply (~72 ms at 10k) |
| 10k performance | Loads and round-trips comfortably in Chromium | No fallback needed; keep generation off the main thread or chunked if larger than 10k is later required |
| Title click | Links are `External`/`Internal` only, no callback | Flow pointer handler maps selected `[column,row]` to note path and sends open-note message |

## Q5 - Mapped-cell writeback via surgical typed set-property writer

### Existing building blocks (fact-checked)

- `setProperty` in `src/core/graph/writeTools.ts` is string-only and quotes ambiguous values: writing `"5"` produced `priority: '5'` (a string, not a number).
- `editFrontmatterField` in `src/shared/frontmatterUtils.ts` accepts a typed value, edits only the target key's line(s) and has a safety check that re-parses the YAML.
- `updateNoteContent` in `src/core/graph/noteContent.ts` writes atomically (temp file + rename), preserves mode, and accepts `expectedMtime` to stop on a disk change.

### Probe results in a real temporary Git repository

Single-cell write (`priority: 3` to number `5`):

```diff
diff --git a/notes/task.md b/notes/task.md
index e06dc9c..13e1ed2 100644
--- a/notes/task.md
+++ b/notes/task.md
@@ -4 +4 @@ status: In progress
-priority: 3
+priority: 5
```

`git diff --stat` reported `1 file changed, 1 insertion(+), 1 deletion(-)`. The body, owner, reviewers, order and line endings were untouched.

- **Undo**: writing the previous typed value `3` back restored exact bytes; `git diff` was empty.
- **Invalid revert**: `priority: "abc"` was rejected by typed validation before any write; the file was byte-identical after.
- **Disk-change conflict stop**: after an external append to the second sample note, a write using the stale expected mtime threw a `changed on disk (expectedMtime ..., on-disk mtimeMs ...); read the note again and retry.` error. The external edit remained on disk.
- **Bulk summary**: a mixed session reported 2 notes changed, 4 write attempts including the undo restore, 1 invalid value reverted, 1 conflict stopped, and 3 undo cells. Persisted changes were one status cell in the first sample note and one priority cell in the second sample note; the conflicting note kept its external edit.

### Works / gaps / fallback

- **Works**: typed surgical frontmatter editing and atomic mtime-guarded writing already exist as shared primitives.
- **Gaps**: `setProperty` does not accept typed values; there is no panel-level undo stack, mapped-cell metadata or bulk result contract yet.
- **MVP direction**: add a typed mapped-property writer over `editFrontmatterField` + `updateNoteContent` with per-cell validation, per-note mtime conflict stop, in-memory undo snapshots, and a plain-language bulk summary. Never write derived/formula columns; never delete rows in-sheet.

## Q6 - Identity / Me preset

### Existing code (fact-checked)

- No `people.yaml` or `.flow` people file support exists in the repository.
- There is an existing `review.commentAuthor` setting (`reviewCommentAuthor`) and a `readGitUserName` helper in `src/editor/handlers/settings/coreSettingsHandler.ts` that reads `git config user.name`.
- Git commit authors are read only by the git history view in `src/editor/handlers/gitHandlers.ts`; no code stores commit author as note ownership.

### Probe results

A simple normaliser (strip `[[...]]` / alias and lowercase) matched:

| Case | Result |
| --- | --- |
| `owner: "[[Alice]]"` vs me `alice` | true |
| `assignee: "Alice"` vs me `alice` | true |
| `reviewers: ["[[Alice]]"]` vs me `alice` | false (reviewer is not owner) |
| `owner: ["[[Alice]]", "[[Bob]]"]` vs me `bob` | true |
| unresolved identity (empty) | defaults to Team, never guesses |

### Works / gaps / fallback

- **Works**: exact owner/assignee matching covers the common case without a new data file.
- **Gaps**: no explicit sheet identity setting yet; no alias/email mapping.
- **MVP direction**: simple exact owner/assignee matching against one explicit identity (prefer a sheet identity setting with the existing git-name helper; if unresolved, the panel opens on Team and Mine stays empty). `.flow/people.yaml` is a later decision gate. `last-committed-by` stays an activity hint only and never becomes ownership.

## Risks and residuals

- AutoFilter/sort are not native to IronCalc `0.9.1`; every filter/sort action rebuilds the ephemeral model. At 10k rows this is sub-second, but it is a full regeneration, not an in-place edit.
- The workbook component has no documented cell-change callback; relying on inline IronCalc edits would make validation, per-cell capture and mapped-only editing fragile.
- Text `CellIs` conditional formatting did not apply in the probe; formula rules work and must be used.
- A Flow-owned overlay must handle keyboard navigation, focus return, screen-reader labels and narrow split widths; this is product-facing UI work, not just wiring.
- Graph JSON/SQL format changes need a schema version bump and full reparse; existing MCP/LM readers must keep the old string `properties` map until a later version.
- Writeback must never silently overwrite an external change; per-note mtime stop and plain-language summary are part of the MVP.
- `SORT`/`FILTER` formulas spill into cells; they are evidence of engine math only, not a replacement for mapped-cell editing or AutoFilter.

## Reproducibility notes

Probes ran in the spike worktree against the existing dependencies (`@ironcalc/wasm` and `@ironcalc/workbook` `0.9.1`, `@ironcalc/nodejs` `0.9.1`) with throwaway Jest, Node ESM and Playwright specs. The worktree probe files were deleted before the final commit; no production or harness behaviour changed in this spec.
