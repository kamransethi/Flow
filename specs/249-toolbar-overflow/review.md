# Review — Spec 249 toolbar-overflow

- **Scope**: branch `spec-249-toolbar-overflow`, base `origin/develop` `42740e0`.
- **Reviewer**: implementer self-check before Pepper's flow-review (Pepper runs flow-review + full gate on the merged tree per brief).
- **Focused evidence**: typecheck, ESLint, focused Jest (4 planner/title/architecture suites, 24 tests), full geometry matrix (15 Playwright tests × 7 widths; 15 passed), vendor verdicts at 480px (6 passed), affected surface specs (129 tests; pass after PDF narrow-pane expectation updated to two-click `⋯`), refreshed acceptance evidence for all changed surfaces.
- **Local gate**: `xvfb-run -a npm run gate` passed on `f371473` (886 Jest suites / 9674 tests, Playwright smoke 208 passed, E2E smoke 13 passed, visual 6 passed); details in `evidence.md`.
- **Amendment (`a866135`)**: Kamran-approved prototype implement+validate amendments folded in — ladder order labels → fold decorative/secondary → compact essential units → fold standard → fold essential last resort, explicit non-duplicate filename truncate/drop test, remaining Wave 2/3 lists, 12 long-path PDF/DOCX/PPTX screenshots at 320/480/720/1280 visually checked, RC `2026.12.2902` superseded/rebuild implication recorded. Rerun after amendment: focused Jest 5 suites / 41 tests passed; geometry matrix 15 passed; vendor 6 passed; `lint:all` passed all 22 checks.
- **Status**: awaiting Pepper flow-review. No merge, push, publish or version bump done.
