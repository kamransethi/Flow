# Decision: Skills Marketplace Reimagining

- **Slug**: skills-marketplace-reimagining
- **Decided**: 2026-12-23
- **Verdict**: go
- **Artifacts reviewed**: intake.md? | research.md? | problem.md | concept.md?

## Scorecard

| Criterion | Rating | Justification |
|-----------|--------|---------------|
| Problem validity | strong | Current marketplace is fragmented and hard to navigate; users struggle to discover quality skills |
| Evidence strength | adequate | Concept.md provides a clear, detailed option with measurable performance targets (<2s load) |
| Value vs. inaction | strong | A unified marketplace directly improves skill discovery and adoption — core to Flow's agent ecosystem |
| Feasibility / appetite | strong | Single CSV load + client-side filtering fits a 2–3 week appetite; Installed tab can defer to Phase 2 |
| Strategic fit | strong | Aligns with Flow's agent-first architecture and marketplace extensibility goals |
| Risk posture | adequate | Key risks (data freshness, filter UX) identified and mitigated via CSV approach and shared shell |

## Verdict & Rationale

**Go.** The problem is real and high-value: users cannot reliably find and install quality skills today. Option A (Tabbed Marketplace) provides a credible, scoped solution with three tabs (Best Skills / My Sources / Installed), category sidebar, filter rail with Platform/Vendor/Quality toggles and metric sliders, and a shared-shell detail panel. The <2s load target via single CSV + client-side filtering is achievable within a sane appetite. Installed tab is explicitly scoped to Phase 2, keeping Phase 1 focused. Evidence strength is adequate — the concept is shaped with concrete UX and performance targets. Strategic fit is strong: this unblocks the agent ecosystem that Flow's architecture depends on.

## If go — Handoff to `/speckit-specify`

- **Problem**: Users cannot discover, evaluate, and install Flow skills efficiently; the current marketplace lacks structure, filters, and a unified install flow.
- **Chosen approach**: Option A — Tabbed Marketplace (Best Skills / My Sources / Installed tabs; category sidebar; filter rail with Platform, Vendor, Quality toggles and metric sliders; shared-shell detail panel; <2s load via single CSV + client-side filtering).
- **In scope / out of scope**: 
  - In scope: Three-tab shell, category navigation, filter rail, detail panel, CSV data source, install action from Best Skills and My Sources tabs.
  - Out of scope: Installed tab management (Phase 2), server-side search, ratings/reviews, skill updates/notifications.
- **Success metrics**: <2s initial load; <100ms filter response; successful install from Best Skills/My Sources tabs; zero console errors.
- **Carried-forward open questions**: 
  - CSV schema finalization (fields for Platform, Vendor, Quality tier, metrics)
  - Shared shell detail panel component API (reuse from spec 129/135)
  - Install flow error handling and rollback UX
  - Accessibility audit for filter rail and tab keyboard navigation