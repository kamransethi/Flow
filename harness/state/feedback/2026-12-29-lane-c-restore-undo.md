# Harness feedback

| Date | Spec | Friction | Proposed fix |
| --- | --- | --- | --- |
| 2026-12-29 | specs/242-wordlike-restore-recovery | `acceptance:verify` for already-complete specs went stale after shared surfaces changed (`editor.ts`, `flowHome.ts`, `ShareCard.tsx`), and Playwright checks failed until `npm run build:playwright-harness` was run manually. | Have `acceptance:verify` build the Playwright harness when a row check uses Playwright, or document that prerequisite in the verify output. |
