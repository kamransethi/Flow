# Requirements checklist: review-harness

- [ ] Every requirement has a numbered FR id and an AC that a check verifies.
- [ ] Plan names the test layer and the files or areas touched.
- [ ] Tasks cover every FR (and AC) and are checked before Status: Implemented.
- [ ] Mockups, research notes and evaluation reports are tracked under this spec folder.
- [ ] Linked checks/tests pass and `npm run gate` is green.
- [ ] Reviewer agents are named `flow-reviewer` and `flow-spec-reviewer`, pinned to `openrouter/~z-ai/glm-flash-latest`, and `flow-wave` is unchanged.
- [ ] `lint:review` is a gate level (not `lint:all`) and fails on missing, stale or wrong-base review artifacts.
- [ ] `check:review-model` detects missing models; `session:start` warns and `wave:next` fails fast.
- [ ] Spec review is advisory (`spec-review.md`) and not gate-blocking.
- [ ] The change itself has a valid `review.md` and a green gate on the committed HEAD.
