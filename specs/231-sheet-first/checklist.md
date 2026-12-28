# Requirements checklist: sheet-first

- [x] Every requirement has a numbered FR id and an AC that a check verifies.
- [x] Plan names the test layer and the files or areas touched.
- [x] Tasks cover every FR (and AC) and are checked before Status: Implemented.
- [x] Decision gates D1-D5 in `spec.md` are answered by the owner before their slice starts.
- [x] Spike evidence report and screenshots are tracked under this spec folder.
- [x] Only mapped cells are editable; derived/formula columns are read-only; in-sheet row delete is disabled; snapshot export is labelled.
- [x] Disk-change conflict stops writes without overwriting; invalid values revert with a plain-word reason; undo restores exact bytes.
- [x] Accessibility checked: keyboard reachability, focus return, accessible names, non-colour cues, light/dark themes.
- [x] Narrow split-editor layout and shared Flow chrome/status bar are covered by tests.
- [x] Linked checks/tests pass and `npm run gate` is green before `Status: Implemented`.
