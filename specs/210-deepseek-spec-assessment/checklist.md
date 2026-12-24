# Requirements checklist: deepseek-spec-assessment

- [x] Every requirement has a numbered FR id and an AC that a check verifies.
- [x] Plan names the test layer and the files or areas touched.
- [x] Tasks cover every FR (and AC) and are checked before Status: Implemented.
- [x] Mockups, research notes and evaluation reports are tracked under this spec folder.
- [x] Linked checks/tests pass and `npm run gate` is green.
- [x] Only the six development-workflow skills move to `.agents/skills/`; the dogfood product-skill copies stay under `.opencode/skills/`.
- [x] ADR 0035 is active and the generated ADR catalog is current.
- [x] A smoke assessment writes artifacts only under `.specify/assessments/<slug>/`.
