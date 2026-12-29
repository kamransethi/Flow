# Tasks: docs-phase0-leaks

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Fact-check old-name occurrences, guide counts/claims (`package.json` 109 commands, 12 custom editors, 19 LM tools), save-fidelity ADR and AI-off-by-default behaviour (FR-001, FR-003, AC-001, AC-003)
- [x] T002 Retitle get-started and replace remaining old display-name references in docs site frontmatter/H1/UI/JSON-LD, keeping install routes, commands and links unchanged (FR-001, AC-001)
- [x] T003 Compress `media/readme/graph.gif` under 1.5 MB at the same path and record before/after bytes, dimensions and frames (FR-002, AC-002)
- [x] T004 Publish the Obsidian-alternative guide with cleaned draft, honest comparison/disclosure, verified counts, CLI/MCP sentence, internal links, install CTAs with click attributes, rewrite/sidebar and internal links to it (FR-003, AC-003)

## Phase 2: Verification and lifecycle

- [x] T005 Run `npm run docs:build` and `node specs/241-docs-phase0-leaks/verify-built-site.cjs`; refresh spec 224 acceptance evidence for the FlowHome.vue change (FR-003, FR-004, AC-001, AC-003, AC-004)
- [ ] T006 Commit feature work, run `npm run gate` through the FIFO queue, finish/merge/push develop 0 ahead/0 behind while preserving local commits (FR-004, AC-004)
- [ ] T007 Deploy docs via `release-docs` workflow dispatch and live-verify guide/get-started titles, sitemap 18 URLs, one GSC meta and one GoatCounter script per page, graph.gif raw URL 200 and listing references; record evidence and residuals (FR-002, FR-004, AC-002, AC-004)
