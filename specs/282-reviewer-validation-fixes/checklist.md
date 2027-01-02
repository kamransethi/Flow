# Requirements checklist: reviewer-validation-fixes

- [x] Every requirement has a numbered FR id and an AC that a check verifies.
- [x] Plan names the test layer and the files or areas touched.
- [x] Tasks cover every FR (and AC) and are checked before Status: Implemented.
- [x] Mockups, research notes and evaluation reports are tracked under this spec folder.
- [x] Linked checks/tests pass and `npm run gate` is green.
- [x] Spec review recorded in `spec-review.md` (advisory; `flow-spec-reviewer` dispatched before implementation).
- [x] Reviewer agents can write their artifacts from worktree-relative paths and the skill/agents require stale-test checks and host-agnostic shell guidance.
- [x] Advisory spec review is required in `flow-build`, scaffolded in new specs and visible in non-failing `lint:specs` output.
- [x] Worktree session-Location guidance and the spec 281 retro feedback are recorded.
