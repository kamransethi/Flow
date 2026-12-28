---
id: "0039"
title: "Typed properties and ephemeral sheet"
status: active
date: 2026-12-28
---

# ADR 0039 — Typed properties and ephemeral sheet

## Rule

- **Frontmatter stays the source of truth; the sheet is an ephemeral IronCalc lens.** Flow Sheets generates a fresh IronCalc `0.9.1` workbook from the Knowledge Graph index on open, preset and sort; it never saves a workbook or sidecar `.xlsx` as a second truth.
- **The graph indexes raw and typed properties.** `GRAPH_SCHEMA_VERSION` 12 stores each property's original YAML source text, its kind (`string`, `number`, `boolean`, `date`, `array`, `object`, `null`, `unparseable`, plus `legacy` for pre-v12 snapshots), and its typed JSON value. The existing `properties: Record<string, string>` map remains for MCP/LM/CLI readers. Malformed frontmatter records `frontmatterParse: "unparseable"` rather than silently producing no properties.
- **Wikilinks record provenance.** `links.property_key` carries the frontmatter key that produced a wikilink (single value, array item or multi-line value); body and markdown links carry `""`. Index `idx_links_property_key(property_key, resolved_id)` serves property-key edge queries.
- **Only mapped cells write, surgically.** Flow-owned overlay editor/dropdown edits mapped scalar cells; the IronCalc grid is read-only and Title is read-only (opens the note). The typed writer edits only the target YAML line(s) through `editFrontmatterField` and writes atomically through `updateNoteContent` with an expected-mtime guard; conflicts stop with no bytes written. Derived/formula columns and row deletion are disabled.
- **Identity is explicit.** The dedicated `flow.sheet.identity` setting (with the existing `Use Git user.name` helper) backs Mine / Needs my decision by exact owner/assignee/decision-owner matching; empty identity opens Team. `.flow/people.yaml` is deferred and last-committed-by is activity only, never ownership.

## Enforcement

`src/__tests__/core/graph/sheetTypedProperties.test.ts`, `sheetWrite.test.ts`, `src/__tests__/shared/sheetModel.test.ts`, `src/__tests__/editor/handlers/sheetHandler.test.ts`, `src/__tests__/playwright/sheet-panel.spec.ts`, and the architecture/chrome tests cover typed round-trips, legacy markers, property keys, surgical writes, undo/conflicts, read-only contract, presets, accessibility and 10k generation. `lint:arch` keeps graph indexing/query/writer VS Code-free and `lint:message-contracts` covers the typed sheet messages.

## Why

String-only properties lost type, turned objects into `[object Object]` and could not sort dates or numbers; substring filters matched `1` inside `10`. Links had no way to distinguish owner from reviewer or blocked-by edges. Product owners need a familiar sheet view without creating a second source of truth or overwriting external edits; regenerating from the typed index and writing back through mtime-guarded surgical frontmatter edits keeps notes authoritative.

## Consequences

- A schema bump reparses notes from disk once; graphs without the v12 typed map load with `legacyProperties: true` and `kind: "legacy"` rows rather than guessing types.
- Typed query helpers sort/filter by real type and match exact values; legacy string maps keep their existing substring behaviour.
- Sorting/filtering regenerates the worksheet (sub-second at 10k in the probe); native IronCalc sort/AutoFilter/validation are not claimed.
- Snapshot export is a labelled CSV copy and never loaded back; `.flow/people.yaml`, saved workbooks and formula editing remain out of scope.

## Alternatives rejected

- Saved IronCalc workbook or sidecar `.xlsx`: creates a second source of truth that drifts from notes.
- Custom Bases/Views grid: rebuilds familiar spreadsheet behaviour IronCalc already supplies.
- Coercing every string at read time or substring matching `value`: ambiguous, no type ordering, false positives.
- Full-file YAML re-dump for mapped writes: noisy diffs and byte loss; surgical line edits + atomic write win.
