# Requirements checklist: reviewer-validation-fixes

- [ ] Every requirement has a numbered FR id and an AC that a check verifies.
- [ ] Plan names the test layer and the files or areas touched.
- [ ] Tasks cover every FR (and AC) and are checked before Status: Implemented.
- [ ] Mockups, research notes and evaluation reports are tracked under this spec folder.
- [ ] Linked checks/tests pass and `npm run gate` is green.
- [ ] Spec review recorded in `spec-review.md` (advisory; `flow-spec-reviewer` dispatched before implementation).
- [ ] Reviewer agents can write their artifacts from worktree-relative paths and the skill/agents require stale-test checks and host-agnostic shell guidance.
- [ ] Advisory spec review is required in `flow-build`, scaffolded in new specs and visible in non-failing `lint:specs` output.
- [ ] Worktree session-Location guidance and the spec 281 retro feedback are recorded.
