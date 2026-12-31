# Feature Specification: remove-upstream-attribution

**Spec**: `274-remove-upstream-attribution`
**Mockup**: `(manual)`
**Created**: 2026-12-31
**Status**: Implemented (2026-12-31)
**Workflow**: spec-kit
**Surfaces**: README.md, docs/site VitePress footer and home page copy, THIRD_PARTY_LICENSES.md, listing metadata test
**Default state**: Documentation only; no product behaviour or runtime defaults change.
**Visual evidence**: none (no UI, docs-only copy change)
**Distinct from**: `specs/273-docs-launch-update` by removing public upstream attribution while preserving the legal MIT notice, without changing feature documentation coverage.

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: Remove public-facing attribution to the upstream project from Flow's public docs while keeping the required MIT copyright and permission notice.
- **Scope**: README.md, docs/site VitePress footer and home page copy, THIRD_PARTY_LICENSES.md metadata, and the listing metadata regression test. Historical records such as CHANGELOG.md past entries, specs and internal analysis notes stay untouched.
- **Assumptions / exclusions**: Independence change, not a licence change. No upstream links or "fork of" framing in public material. The bare MIT notice in THIRD_PARTY_LICENSES.md is preserved. No publish, deploy, release build or version bump.
- **Confirmed paraphrase**: Owner decision 2026-12-31: remove public upstream attribution from Flow docs, keep the legal MIT notice, do not rewrite historical records, ship through the normal feature gate and finish flow.

## Approaches considered

- **Option 1**: Targeted copy edits in public docs with the MIT notice preserved and a regression guard in the listing metadata test. Chosen: smallest complete change.
- **Option 2**: Remove the licence notice too. Rejected: required while substantial upstream code remains.
- **Option 3**: Rewrite all historical records. Rejected: historical records stay as written.

## Problem

Flow's public docs and website frame it as a community fork with attribution and links to the upstream project, which conflicts with the owner's independence decision. The legal MIT notice must remain.

## User scenarios

- As a reader of the README or website, I see Flow described on its own terms with no upstream credit, fork framing or upstream links.
- As a licence reviewer, I still find the required upstream MIT copyright and permission notice in THIRD_PARTY_LICENSES.md.

## Requirements

- **FR-001**: Public-facing docs (README.md, docs/site, walkthroughs) contain no upstream project name, organization name, upstream links or "fork of" attribution framing.
- **FR-002**: THIRD_PARTY_LICENSES.md keeps the bare upstream MIT copyright and permission notice unchanged and contains no descriptive attribution line or upstream repository links.
- **FR-003**: Historical records (CHANGELOG.md past entries, specs, docs/analysis, handoffs) are not rewritten; the listing metadata test guards against reintroducing public attribution and confirms the MIT notice remains.

## Clarifications

- None.

## Acceptance criteria

- **AC-001** (Journey, FR-001): Case-insensitive grep over README.md, docs/site and media/walkthrough returns zero upstream name or organization matches and no "fork of" framing.
- **AC-002** (FR-002): The fenced MIT notice in THIRD_PARTY_LICENSES.md is byte-identical to before; the only remaining upstream name match is the copyright holder inside that legal notice.
- **AC-003** (FR-003): The listing metadata test passes, documentation lints and `npm run gate` are green, and `git diff` touches no historical record.

## Out of scope

- Licence changes, product code, settings, package metadata, release builds, publishing, deployment, and rewriting historical records or internal analysis.

## Testing

- Layer: documentation tier plus the listing manifest Jest guard; FlowHome.vue surface hashes refreshed with `npm run acceptance:verify -- specs/224-docs-hero-alive-lines/acceptance/docs-hero-alive-lines.md`.
- Proof: `npm test -- src/__tests__/architecture/listingManifest.test.ts`, `npm run lint:docs`, `npm run lint:specs`, `npm run lint:acceptance`, grep verification, and `npm run gate` for AC-001 through AC-003.

## Files

| File | Role |
| --- | --- |
| `README.md` | Neutral product summary without upstream attribution |
| `docs/site/.vitepress/config.mts` | Footer licence message without fork framing |
| `docs/site/.vitepress/theme/FlowHome.vue` | Open-source and footer copy without upstream attribution |
| `THIRD_PARTY_LICENSES.md` | Keep bare MIT notice; remove descriptive attribution and upstream links |
| `src/__tests__/architecture/listingManifest.test.ts` | Guard README against attribution and confirm MIT notice |
| `specs/224-docs-hero-alive-lines/acceptance/docs-hero-alive-lines.evidence.json` | Refresh FlowHome.vue production-surface hashes |
| `specs/274-remove-upstream-attribution/**` | Spec artifacts |
