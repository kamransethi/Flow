# 2026-12-28 - Flow sheet-first MVP implementation (spec 231)

Implemented spec 231 sheet-first MVP end-to-end with approved D1-D5 recommendations (Kamran approval 2026-12-27 23:24 EST).

- Graph engine: v12 schema adds raw/typed frontmatter properties, legacy/unparseable markers, `links.property_key` + `idx_links_property_key`, typed query/provenance helpers, and legacy `properties` string map retained for MCP/LM/CLI readers.
- Flow Sheets: `Flow: Open Flow Sheets` (`flow.openSheets`) opens an ephemeral IronCalc 0.9.1 panel built from the index (default + discovered columns, typed cells, freeze, widths, formula CF/non-colour cues), six presets, typed sort regeneration, Flow overlay editor for mapped cells with read-only Title/Links/grid, open-note Title click, mtime-guarded surgical writeback, exact-byte undo, plain-language bulk summary, labelled snapshot CSV export, and in-panel help.
- Identity: `flow.sheet.identity` setting + Use Git name helper; exact owner/assignee/decision-owner matching; empty identity opens Team; `.flow/people.yaml` deferred; last-committed-by never ownership.
- Validation: Jest engine/writer/shared/host/settings tests, real IronCalc Playwright suite (12 tests incl 10k ~766 ms wall / ~495 ms generation), light/dark screenshots in `specs/231-sheet-first/evidence/`, refreshed acceptance evidence for specs 208/215, ADR 0039, docs/CHANGELOG/help, verification in `specs/231-sheet-first/verification.md`.
- Finish: task complete in worktree; run full gate (required levels) then `npm run feature:finish` to merge/push develop. No credential read, no publish/release, no scope expansion.
