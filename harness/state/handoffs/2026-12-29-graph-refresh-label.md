# Graph Refresh label follow-up (2026-12-29)

- Owner commit `2e20813` renamed the 2D graph toolbar button
  `Replay entrance` -> `Refresh` (tooltip `Refresh the graph`) in
  `graphToolbar.ts`; behaviour unchanged, still `replayEntrance()`.
- This lane updates the Playwright/unit expectations (button name
  `Refresh`, 2D-only, click still triggers `replayEntrance`), the
  Unreleased CHANGELOG line and production spec 221 copy
  (spec/plan/checklist/tasks/acceptance). Prototype HTML, B/C frame
  copy and the 2026-12-25 handoff keep `Replay entrance` as the
  historical prototype label.
- Acceptance evidence re-verified: `graphToolbar.ts` surface hash
  `e2644766...` matches the Mac canonical clone's uncommitted
  evidence refresh, which this supersedes (patch preserved on the
  Mac at `/tmp/mac-evidence-refresh-2026-12-29.patch` before sync).
- Flag for owner: `Refresh` may imply data/graph reload; it only
  replays the entrance. Label/behaviour left as the owner set them.
- Launch held; nothing published.
- Gate unblock (separate commit): the OFK canvas E2E smoke failed
  twice in full-sequence runs (passed alone) on a strict-mode tab
  locator matching both the preview and custom-editor tabs for
  `canvas.openflow.json`; the assertion now takes `.first()`.
  Identical test/product code at base `7d87300`, unrelated to the
  graph rename.
