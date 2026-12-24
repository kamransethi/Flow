# Idea Intake: Skills Marketplace Reimagining

- **Slug**: skills-marketplace-reimagining
- **Created**: 2026-12-23
- **Source**: pasted text
- **Type**: improvement

## Idea (as captured)

Reimagine the Skills Library (called "marketplace" by the user) as a fast, data-rich marketplace with relevant filters and excellent UX. Current problems:

1. Takes ~30 seconds to load because it makes individual gh CLI calls per skill to fetch metadata
2. Shows corporate filters (Lifecycle, Risk, Audience) that don't match Best Skills data
3. Best Skills CSV has rich data: rank, WIS score, popularity, momentum, buzz, maintenance, trust, coverage, anomaly, category, platform, vendor, group_size, flags
4. UI doesn't follow shared shell pattern from visual uplift phase 2 (spec 182)

## Restated

The Skills Library needs a complete reimagining to address severe performance issues (~30s load time from per-skill CLI calls), replace mismatched corporate filters with filters that match the rich Best Skills CSV data (rank, WIS score, popularity, momentum, buzz, maintenance, trust, coverage, anomaly, category, platform, vendor, group_size, flags), and adopt the shared shell UI pattern from visual uplift phase 2.

## Origin & Context

- **Raised by**: [NEEDS CLARIFICATION]
- **Trigger**: [NEEDS CLARIFICATION]

## First-Glance Unknowns

- [NEEDS CLARIFICATION: Who raised this and what prompted it?]
- [NEEDS CLARIFICATION: What is the current tech stack for the Skills Library UI?]
- [NEEDS CLARIFICATION: Where is the Best Skills CSV hosted/accessed?]
- [NEEDS CLARIFICATION: What is the target performance budget for load time?]
- [NEEDS CLARIFICATION: Are there existing components from spec 182 that should be reused?]
- [NEEDS CLARIFICATION: What is the current data flow for skill metadata?]
- [NEEDS CLARIFICATION: Should the CSV data be pre-processed/cached or fetched dynamically?]
- [NEEDS CLARIFICATION: What are the priority filters users actually need vs. the corporate ones?]