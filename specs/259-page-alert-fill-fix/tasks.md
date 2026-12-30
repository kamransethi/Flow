# Tasks: page-alert-fill-fix

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Reproduction and fix

- [x] T001 Add the failing Playwright check for NOTE/WARNING/CAUTION fill, hue border and page containment in Page view before the fix (FR-001, FR-002, AC-001)
- [x] T002 Add the inner `.github-alert-card` wrapper and move alert surface styling so Page view keeps fill/border inside page lines; update the review-comment alert selector (FR-001, AC-001)

## Phase 2: Evidence, review and verification

- [x] T003 Capture and view the eight light/dark, 700/1280, Page-view on/off alert screenshots; run focused Playwright/Jest checks (FR-001, FR-002, AC-001, AC-002)
- [x] T004 Write spec/plan/tasks/checklist, escaped-defect entry, CHANGELOG/docs and flow-review artifact; run full `npm run gate`, handoff and push branch without merge or publish (FR-003, AC-003)
