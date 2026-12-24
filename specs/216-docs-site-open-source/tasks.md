# Tasks: docs-site-open-source

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Site rewrite and media

- [x] T001 Rebuild the landing page, docs home, install/copy components and light VitePress theme for an open-source audience modelled on Tolaria (FR-001, FR-005, AC-001)
- [x] T002 Remove the old payments/RBC media and capture fresh feature-tour screenshots, posters and demo videos into `docs/site/public/landing` and `docs/site/shots` (FR-002, AC-002)
- [x] T003 Rewrite every documentation page for an open-source audience, add feature-tour and forms/HTML-outlines pages, and update config routes, sidebar, nav and SEO metadata (FR-003, AC-003)

## Phase 2: Repeatable capture and verification

- [x] T004 Replace the stale capture tooling with the cross-platform feature-tour capture library/script/README and `docs:screenshots` npm script (FR-004, AC-004)
- [x] T005 Verify the docs build, preview the home/docs pages, check no obsolete terms or unreferenced media remain, and run the gate (FR-001, FR-002, FR-003, FR-004, FR-005, AC-001, AC-002, AC-003, AC-004)
