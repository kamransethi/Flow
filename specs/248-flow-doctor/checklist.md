# Requirements checklist: flow-doctor

- [x] Every requirement has a numbered FR id and an AC that a check verifies.
- [x] Plan names the test layer and the files or areas touched.
- [x] Tasks cover every FR (and AC) and are checked before Status: Implemented.
- [x] Mockups, research notes and evaluation reports are tracked under this spec folder (none needed; CLI diagnostic).
- [x] Linked checks/tests pass and `npm run gate` is green (Windows pre-existing gitSync autocrlf failure reproduced on clean develop; gate rerun with repo-matching `core.autocrlf=false` env override and recorded in evidence log).
- [x] `flow-review` recorded for the `src/shared/` change with findings fixed and re-review clear.
- [x] Real `flow doctor` table and `--json` evidence plus bundle delta recorded in `evidence/evidence-log.md`.
- [x] No silent installs/`--fix`; docs mark next-release availability and use neutral examples only.
- [x] Branch pushed; `develop` not merged/pushed before the finish token.
- [x] Option A finish integration: merged `origin/develop` `2802931`; 3 pre-existing Windows visual snapshots visually inspected, verdicts recorded in `evidence/visual-snapshot-verdicts.md`, only those refreshed.
