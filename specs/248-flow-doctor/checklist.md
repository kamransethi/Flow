# Requirements checklist: flow-doctor

- [ ] Every requirement has a numbered FR id and an AC that a check verifies.
- [ ] Plan names the test layer and the files or areas touched.
- [ ] Tasks cover every FR (and AC) and are checked before Status: Implemented.
- [ ] Mockups, research notes and evaluation reports are tracked under this spec folder (none needed; CLI diagnostic).
- [ ] Linked checks/tests pass and `npm run gate` is green.
- [ ] `flow-review` recorded for the `src/shared/` change with findings fixed.
- [ ] Real `flow doctor` table and `--json` evidence plus bundle delta recorded in `evidence/evidence-log.md`.
- [ ] No silent installs/`--fix`; docs mark next-release availability and use neutral examples only.
- [ ] Branch pushed; `develop` not merged/pushed before the finish token.
