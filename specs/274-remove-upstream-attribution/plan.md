# Implementation Plan: remove-upstream-attribution

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-31

## Approach

- Edit only the public-facing copy that names or links the upstream project: README, VitePress footer and home page copy.
- Strip descriptive attribution and upstream links from THIRD_PARTY_LICENSES.md while leaving the fenced MIT notice byte-identical.
- Update the listing metadata test to reject public attribution and keep asserting the notice, then refresh affected FlowHome.vue acceptance surface hashes.

## Architecture and contracts

- No code, settings, message types, state or persistence touched.
- Documentation and one architecture test guard change.

## Files and layers

- `README.md`, `docs/site/.vitepress/config.mts`, `docs/site/.vitepress/theme/FlowHome.vue`, `THIRD_PARTY_LICENSES.md`: documentation tier.
- `src/__tests__/architecture/listingManifest.test.ts`: Jest guard.
- `specs/224-docs-hero-alive-lines/acceptance/docs-hero-alive-lines.evidence.json`: refreshed production-surface hashes.
- `specs/274-remove-upstream-attribution/**`: spec artifacts and handoff.

## Risks and out of scope

- Historical records intentionally keep old mentions; reported as residuals.
- Website copy changed, so docs build and acceptance verification must run; no deploy, publish, release build or version bump.
