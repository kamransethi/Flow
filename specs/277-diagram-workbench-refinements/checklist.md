# Requirements checklist: diagram-workbench-refinements

- [x] Every requirement has a numbered FR id and an AC that a check verifies.
- [x] Plan names the test layer and the files or areas touched.
- [x] Tasks cover every FR (and AC) and are checked before Status: Implemented.
- [x] Mockups, research notes and evaluation reports are tracked under this spec folder, or explicitly waived with a rationale in the spec.
- [x] Linked checks/tests pass and `npm run gate` is green.
- [x] No bottom save bar; Save/Apply, Edit in IDE, Copy SVG and status are in the top toolbar with accessible announcements and tooltips.
- [x] Plain wheel zooms and persisted zoom restores; Fit resets it.
- [x] Source pane folds from the top toolbar, persists, and resizes by pointer drag and keyboard arrows through the house splitter.
- [x] Edit in IDE warns inline when dirty (Save/Revert/Cancel), collapses the source pane, and opens directly in file mode.
- [x] Line problems jump to the source line; conflicts offer Reload from disk/note.
- [x] Copy SVG copies the current preview; blank source shows a neutral empty state.
- [x] Existing 276 journeys keep working (linked save, inline apply, close guard) and acceptance screenshots are updated.
