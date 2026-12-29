# Branch / spec-number check (2026-12-29)

**Final allocation: 248 flow doctor, 249 toolbar Wave 0+1, 250 comments/slash, 251 this OFK lane.**

1. Initial check after branch start asked whether toolbar already used 249. `git ls-remote --heads origin` from the worktree at 2026-12-29 after fetching:

```
42740e0f69b93bed9074c10d6c8235c4caf023b5	refs/heads/develop
4a940cc5ed9349be6ddf7fd0d578f700e6ce4d38	refs/heads/flow-doctor
75ba67c26e3febc4446234d731c88fceae5d8a17	refs/heads/gh-pages
a3e4bbda016be95c17e117a2fb61f48513e0a41c	refs/heads/ofk-canvas-guards-slash-inserts
```

Local branches/worktrees at that time: `develop` 42740e0, `flow-doctor` 4a940cc (spec 248), `ofk-canvas-guards-slash-inserts` a3e4bbd (this lane). No toolbar branch existed on origin or locally yet, so the branch kept 249 temporarily; flow-doctor owns 248; comments lane allocated 250.

2. Sync chat ruling (Pepper follow-up 3): toolbar owns spec 249. This lane immediately renamed the 249-named spec folder to `specs/251-ofk-canvas-guards-slash-inserts` and updated every reference (spec/plan/tasks/checklist/review/evidence, handoff, code/test comments) to 251. Historical commit messages before the rename keep 249 as-is.
