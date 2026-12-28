# 2026-12-27 - Flow sheet-first spike (spec 231)

Completed the spike-only sheet-first investigation (Kamran approved 2026-12-27 21:35 EST) and stopped at plan approval before MVP implementation.

- Deliverables in `specs/231-sheet-first/`: `spike-report.md` (six evidence answers, timings, screenshots under `evidence/`), MVP `spec.md`, `plan.md`, `tasks.md`, `checklist.md`.
- Key facts: IronCalc 0.9.1 renders/loads 10k rows in about 1.3 s generated (0.75 s CSV panel) and regenerates presets in 33-94 ms; no native sort/AutoFilter/validation/per-cell callback, so MVP recommends index regeneration, Flow overlay editing and flow-side mapping; typed properties/link `property_key` need graph schema additions; surgical typed frontmatter writeback with mtime conflict stop, undo and one-line Git diff proven in a throwaway temp repo; simple owner/assignee identity works without `people.yaml`, unresolved defaults Team.
- Decision gates waiting on Kamran: D1 dropdown/overlay editing, D2 sort regeneration, D3 people.yaml later, D4 Title read-only vs editable frontmatter title, D5 identity source setting.
- Throwaway probe files were removed before commit; no production code/dependencies/schema changed. Gate passed documentation tier; no credential file read, no publication/release.
