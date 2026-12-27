# Tasks: website-cli-docs

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Refine README funnel: primary CTA row under lede (Website `?ref=readme` first, Install Marketplace/Open VSX beside it, GitHub), selling line, repeat website CTAs after hero/feature overview, CLI section, FAQ/support and Documentation footer; CLI guide link + next-release truthfulness note (FR-001, FR-002, AC-001, AC-002)
- [x] T002 Add dedicated CLI guide page and wire docs site (rewrite, sidebar, AI page, agent-tools page, DocsHome, FlowHome, knowledge/reference links) with audited commands/flags/exit codes/MCP 23 tools/troubleshooting/availability wording (FR-004, FR-005, AC-004, AC-005)
- [x] T003 Verify `package.json` homepage; record pending listing fields without changing package metadata (FR-003, AC-003)
- [x] T004 Update analysis docs (funnel, attribution decision + evidence, live-now vs after-publish) and CHANGELOG `[Unreleased]` entries (FR-006, AC-006)
- [ ] T005 Add focused source/config assertions and built-HTML assertion checks; verify docs build, URL status, README preview screenshots (FR-007, FR-008, AC-002, AC-007, AC-008)

## Phase 2: Verification

- [ ] T006 Write `specs/230-website-cli-docs/verification.md` with rationale, files, commits, gate evidence, preview paths and now-vs-after-publish table (FR-008, AC-008)
- [ ] T007 Run gate, finish queue merge/push `develop` 0/0, deploy docs via workflow_dispatch, live verify website/CLI page/sitemap; write handoff/feedback fragments (FR-009, AC-009)
