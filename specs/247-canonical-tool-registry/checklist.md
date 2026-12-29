# Requirements checklist: canonical-tool-registry

- [x] Every requirement has a numbered FR id and an AC that a check verifies.
- [x] Plan names the test layer and the files or areas touched.
- [x] Tasks cover every FR (and AC) and are checked before Status: Implemented.
- [x] Mockups, research notes and evaluation reports are tracked under this spec folder.
- [x] Linked checks/tests pass and `npm run gate` is green.
- [x] Post-review finish fixes verified: atomic writes/`create_note` output, LM no-graph explicit/dry-run regression, stale references, regenerated docs/package, follow-up review and `docs:build` (final gate results in the gitignored session report).
