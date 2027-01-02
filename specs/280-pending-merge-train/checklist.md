# Requirements checklist: pending-merge-train

- [ ] Every requirement has a numbered FR id and an AC that a check verifies.
- [ ] Plan names the test layer and the files or areas touched.
- [ ] Tasks cover every FR (and AC) and are checked before Status: Implemented.
- [ ] Mockups, research notes and evaluation reports are tracked under this spec folder.
- [ ] Linked checks/tests pass and `npm run gate` is green.
- [ ] Flow inventory covers every unmerged branch, worktree, dirty artifact and stale cleanup candidate with state and blocker.
- [ ] Private/control-plane inventory covers `flow-ops-private` branches, live `/srv/flowctl` drift, `flowintel` pending commit and workstation follow-ups.
- [ ] Spec-number collisions are mapped to target numbers (281 CRLF/lane hygiene, 282 docs-changelog) and spec-279 review metadata requirements are recorded.
- [ ] Merge train phases are ordered with Phase 0 unblock and active-session ownership guard first.
- [ ] Per-item gate tiers, review obligations and acceptance/visual checks are recorded.
- [ ] This spec stays Draft with unchecked tasks until the train lands and records completion evidence.
