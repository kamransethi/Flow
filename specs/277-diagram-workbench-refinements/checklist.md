# Requirements checklist: diagram-workbench-refinements

- [ ] Every requirement has a numbered FR id and an AC that a check verifies.
- [ ] Plan names the test layer and the files or areas touched.
- [ ] Tasks cover every FR (and AC) and are checked before Status: Implemented.
- [ ] Mockups, research notes and evaluation reports are tracked under this spec folder, or explicitly waived with a rationale in the spec.
- [ ] Linked checks/tests pass and `npm run gate` is green.
- [ ] No bottom save bar; Save/Apply, Edit in IDE, Copy SVG and status are in the top toolbar with accessible announcements and tooltips.
- [ ] Plain wheel zooms and persisted zoom restores; Fit resets it.
- [ ] Source pane folds from the top toolbar, persists, and resizes by pointer drag and keyboard arrows through the house splitter.
- [ ] Edit in IDE warns inline when dirty (Save/Revert/Cancel), collapses the source pane, and opens directly in file mode.
- [ ] Line problems jump to the source line; conflicts offer Reload from disk/note.
- [ ] Copy SVG copies the current preview; blank source shows a neutral empty state.
- [ ] Existing 276 journeys keep working (linked save, inline apply, close guard) and acceptance screenshots are updated.
