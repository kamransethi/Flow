# Problem Definition: Skills Marketplace Reimagining

- **Slug**: skills-marketplace-reimagining
- **Created**: 2026-12-23
- **Inputs used**: intake.md? | research.md? | user input only

## Problem Statement

Flow users who want to discover, install, and manage agent skills face a Skills Library that loads in ~30 seconds due to per-skill GitHub CLI calls, presents corporate filters (Lifecycle, Risk, Audience) with no underlying data, and uses a UI that doesn't comply with the shared shell pattern established in the visual uplift phase 2 (spec 182).

## Affected Users & Stakeholders

- **Users**: Flow users (developers, AI-assisted workflow builders) — experience slow load times, misleading filters, and outdated UX when browsing skills
- **Stakeholders**: Flow product team — owns the skills marketplace experience and adoption metrics

## Goals

- Fast load time (<2s) for the skills marketplace
- Data-native filters that reflect actual marketplace data (category, platform, vendor, flags, WIS, popularity, momentum, trust, maintenance, rank_change_7d, group_size)
- Excellent marketplace UX aligned with shared shell pattern (spec 182)
- High filter usage and install conversion rates

## Non-Goals

- Adding paid skills (data gap)
- Version compatibility checking (data gap)
- User ratings/reviews (data gap)
- Backend marketplace infrastructure changes

## Success Metrics

- Load time <2s (baseline: ~30s)
- Filter usage >60% of sessions (baseline: unknown)
- Install conversion rate improvement (baseline: unknown)
- User satisfaction score improvement (baseline: unknown)

## Cost of Inaction

Users continue to abandon the skills library due to poor performance and misleading UI. The marketplace fails to showcase the rich Best Skills CSV data (category, platform, vendor, flags, WIS, popularity, momentum, trust, maintenance, rank_change_7d, group_size), reducing skill discovery and adoption. The UI remains non-compliant with the established design system (spec 182), creating inconsistency across the product.

## Open Questions

- [NEEDS CLARIFICATION: What is the current filter usage baseline?]
- [NEEDS CLARIFICATION: What is the current install conversion rate?]
- [NEEDS CLARIFICATION: What is the current user satisfaction score for skills marketplace?]
- [NEEDS CLARIFICATION: Who owns the Best Skills CSV data pipeline and its refresh cadence?]