# Tasks: docs-seo-analytics

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Fact-check and scaffold

- [x] T001 Fact-check all 11 audit findings against `docs/site`, `.github/workflows/release-docs.yml` and live GitHub Pages responses; record differences (FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007, FR-008, FR-009, FR-010, FR-011, AC-001, AC-002, AC-003, AC-004, AC-005, AC-006, AC-007, AC-008, AC-009, AC-010, AC-011)
- [x] T002 Scaffold `specs/225-docs-seo-analytics` with spec, plan, tasks and checklist (FR-012, AC-012)

## Phase 2: Implementation

- [x] T003 Configure sitemap, cleanUrls, per-page meta/OG/Twitter/canonical, JSON-LD and production-only analytics constants in `docs/site/.vitepress/config.mts` (GSC verification set from owner follow-up; GoatCounter empty) (FR-001, FR-002, FR-004, FR-005, FR-006, FR-009, AC-001, AC-002, AC-004, AC-005, AC-006, AC-009)
- [x] T004 Add unique keyword titles/H1s/descriptions, descriptive in-body cross-links and the get-started Marketplace link across docs pages; keep sidebar labels short and claims truthful (FR-002, FR-003, FR-008, AC-002, AC-003, AC-008)
- [x] T005 Generate the on-site 1200x630 `docs/site/public/og-image.png` from the existing hero asset (FR-005, AC-005)
- [x] T006 Add SSR Marketplace/Open VSX/GitHub install links and install-click data attributes in `FlowHome.vue`; add the guarded click helper in `theme/index.ts` (FR-007, FR-009, AC-007, AC-009)
- [x] T007 Add the unlinked website privacy draft page with conditional wording (FR-010, AC-010)
- [x] T008 Confirm no `/Flow/robots.txt` is added and document the host-root limitation and root/custom-domain decision (FR-011, AC-011)

## Phase 3: Verification and lifecycle

- [x] T009 Run `npm run docs:build` and assert built HTML/sitemap/meta/JSON-LD/SSR links/alt/exact GSC meta/no GoatCounter script; confirm hero lines and reduced-motion unchanged; record evidence in `verification.md` (FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007, FR-008, FR-009, FR-010, FR-011, AC-001, AC-002, AC-003, AC-004, AC-005, AC-006, AC-007, AC-008, AC-009, AC-010, AC-011)
- [x] T010 Commit implementation, spec, verification, handoff and feedback; run `npm run gate` and fix any failure (FR-012, AC-012)
- [x] T011 Run `npm run feature:finish`, confirm `develop` 0 ahead/behind and push (FR-012, AC-012)
- [ ] T012 Deploy docs via `release-docs` workflow_dispatch, live-verify sitemap 200 and homepage meta, then record live evidence and mark the spec Implemented (FR-012, AC-012)
