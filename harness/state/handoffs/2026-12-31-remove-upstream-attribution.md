# 2026-12-31 - remove-upstream-attribution

## Summary

Removed public-facing upstream attribution from Flow docs while keeping the bare MIT copyright/permission notice in `THIRD_PARTY_LICENSES.md` byte-identical. Spec: `specs/274-remove-upstream-attribution/`. No publish, deploy, release build, version bump or credential/env reads.

## Changed

- `README.md`: neutral product summary without upstream credit or links.
- `docs/site/.vitepress/config.mts`: footer licence message without fork framing.
- `docs/site/.vitepress/theme/FlowHome.vue`: open-source and footer copy without upstream attribution.
- `THIRD_PARTY_LICENSES.md`: removed descriptive attribution and upstream links; kept the bare MIT notice block unchanged.
- `src/__tests__/architecture/listingManifest.test.ts`: guard rejects public attribution and confirms the MIT notice.
- `specs/224-docs-hero-alive-lines/acceptance/docs-hero-alive-lines.evidence.json`: refreshed FlowHome.vue production-surface hash.

## Residuals / remaining mentions

- `THIRD_PARTY_LICENSES.md`: legal MIT notice retains the upstream copyright line.
- Historical records intentionally untouched: `CHANGELOG.md` past entry, `docs/analysis/phase-1-growth-status.md`, `harness/state/handoffs/2026-12-27-listing-fix-227.md`, `specs/203-review-comments/*`, `specs/226-docs-growth-record/spec.md`.
- `src/__tests__/architecture/listingManifest.test.ts`: negative assertion names the upstream project to block reintroduction (not public-facing docs).
- Public docs grep (README, docs/site, media/walkthrough) returns zero upstream name/link/fork-of matches.
