# Branch / spec-number collision check (2026-12-29)

Pepper update asked whether the toolbar Wave 0+1 branch/spec already uses 249.

Command: `git ls-remote --heads origin` from the worktree at 2026-12-29 after fetching.

```
42740e0f69b93bed9074c10d6c8235c4caf023b5	refs/heads/develop
4a940cc5ed9349be6ddf7fd0d578f700e6ce4d38	refs/heads/flow-doctor
75ba67c26e3febc4446234d731c88fceae5d8a17	refs/heads/gh-pages
a3e4bbda016be95c17e117a2fb61f48513e0a41c	refs/heads/ofk-canvas-guards-slash-inserts
```

Local branches/worktrees: `develop` 42740e0, `flow-doctor` 4a940cc (spec 248), `ofk-canvas-guards-slash-inserts` a3e4bbd (this lane). No toolbar branch exists on origin or locally, so there is no observable toolbar spec 249 to collide with. flow-doctor owns 248 (our spec was renumbered 248 -> 249 at branch start); comments lane is allocated 250. This lane keeps spec 249. If a later toolbar branch appears at 249 before the serial finish token, renumber this lane then.
