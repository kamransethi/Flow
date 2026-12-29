# Branch note — spec-221-graph-2d-return

## Session 2026-12-28 (plan only)

- Owner decision recorded in plan: Variant A — Constellation Bloom (pure A), direct `d3-force` 3.0.0, no `force-graph` wrapper.
- Wrote `specs/221-graph-2d-return/plan.md`, `tasks.md`, `checklist.md`; stopped at plan approval, no production code.
- Fact-check: `d3-force` already in `package.json`/lockfile; 2D renderer is Three.js WebGL (spec 184); prototype colours/dev strip/custom O(n²) collide need production mapping.
- Baseline release build: `dist/graph.js` 975,774 B (budget 1,069,056 B); planned lazy `graph-engine.js` split; estimated net +5–20 KB when 2D opens, exact measured delta pending implementation.
- Lane constraints: local worktree only; do not finish/merge/push to `develop` from this MacBook lane; SHITBOX/coordinator queue owns finish. No publish. `CREDENTIALS.env` never read.
- Next: Kamran plan approval, then implement slices in `tasks.md`.
