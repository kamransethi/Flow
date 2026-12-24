# Feature Specification: docs-site-open-source

**Spec**: `216-docs-site-open-source`
**Mockup**: `(manual)`
**Created**: 2026-12-24
**Status**: Implemented (2026-12-24)
**Workflow**: spec-kit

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

- **Goal**: Replace the RBC-era docs site with a complete open-source marketing site and documentation set modelled on the simpler Tolaria site, using fresh screenshots and short videos captured from the `flow-feature-tour` workspace.
- **Scope**: `docs/site/` landing page, documentation pages, theme/CSS, VitePress config, public landing media and docs shots; a repeatable capture tool under `scripts/docs-screenshots/`; the `docs:screenshots` npm script; a CHANGELOG entry.
- **Assumptions / exclusions**: No product behaviour changes and no `.github/workflows/` changes; the existing install scripts and `flow-assets` copy stay as they are; packaging/publishing and GitHub Pages deploy are not run here.
- **Confirmed paraphrase**: The owner asked to rewrite the site completely for an open-source audience, drop payments and leadership-deck content and images, model it after Tolaria, and show the system with judicious videos and images from the feature-tour demo repo, with no shortcuts.

## Approaches considered

- **Option 1**: Patch the existing dark Apple-style landing page and swap images.
- **Option 2**: Rebuild the site around a Tolaria-like blue hero band, light documentation theme, bold feature cards, principles, platform install tabs, feature-tour section and open-source story, capturing all media from `flow-feature-tour` with a repeatable script.
- **Chosen**: Option 2. It replaces the obsolete RBC framing and payments imagery rather than layering new copy over it, and leaves a repeatable capture path for future docs refreshes.

## Problem

The published docs site was written for an RBC audience: its screenshots showed payments onboarding, payment requirements and a leadership deck, and its media could not be regenerated because the old capture workspace and macOS-only scripts were stale. Open-source visitors arriving from GitHub or the Marketplace saw payments use cases instead of the actual demo workspace and could not tell how to install, explore or contribute to Flow.

## User scenarios

- As an open-source developer, I want a simple landing page that explains what Flow is, why it is safe and free, and how to install it, so I can decide in one scroll whether to try it.
- As a new user, I want to see real screenshots and short demos from the feature tour, so I understand writing, diagrams, Office files, forms and outlines without guessing.
- As a contributor, I want docs that match the current product and feature-tour examples, so I can learn the features and contribute confidently.
- As a maintainer, I want a repeatable capture script that reads the feature-tour repository and writes site media, so the site does not drift back to stale screenshots.

## Requirements

- **FR-001**: The landing page (`FlowHome.vue`) shall be a complete open-source marketing page modelled on the Tolaria structure: blue hero band with badge and install/GitHub/doc actions, overlapping product window screenshot, facts strip, feature cards with real demo media, feature-tour section, principles grid, tabbed install options, open-source story, documentation cards, call-to-action band and footer.
- **FR-002**: All `docs/site/public/landing` and `docs/site/shots` media shall be regenerated from the `flow-feature-tour` workspace; no RBC, payments onboarding, leadership-deck or obsolete payment imagery or copy shall remain.
- **FR-003**: Documentation pages shall be rewritten for an open-source audience, including new feature-tour and forms/HTML-outline pages, complete diagrams/Office/AI/knowledge/reference coverage, updated navigation, sidebar rewrites and SEO metadata.
- **FR-004**: `scripts/docs-screenshots/` shall provide a repeatable capture tool (`lib.js`, `capture.js`, `README.md`) that copies the feature-tour checkout to a temporary workspace, captures static WebP screenshots and `ffmpeg`-encoded MP4 demo videos, and supports capturing selected groups; `package.json` shall expose `npm run docs:screenshots`.
- **FR-005**: The site theme (`custom.css`, components) shall use a light Tolaria-inspired blue/white design with readable documentation typography, local search/nav/sidebar theming, image lightbox and responsive breakpoints.

## Clarifications

- None.

## Acceptance criteria

- **AC-001** (FR-001, FR-005): `npm run docs:build` succeeds; the built home page and docs home render the rewritten layouts, videos, images, install tabs and documentation cards when previewed locally.
- **AC-002** (FR-002): A tracked search of `docs/site/` for RBC/payments/leadership/bank terms returns nothing in text pages; every file in `docs/site/public/landing/` and `docs/site/shots/` is newly captured from `flow-feature-tour`, referenced by the site, and the old payment images are deleted.
- **AC-003** (FR-003): Every documentation source page has a `rewrites` entry and sidebar/nav link; `npm run docs:build` resolves every internal link and image; new feature-tour and forms/outlines routes appear under `/docs/`.
- **AC-004** (FR-004): `node scripts/docs-screenshots/capture.js` captures media from `FLOW_FEATURE_TOUR_ROOT` or the sibling `flow-feature-tour` checkout and writes screenshots/videos to `docs/site/`; its README documents prerequisites and group filters; `package.json` includes `docs:screenshots`.

## Out of scope

- Changes to the extension's runtime behaviour or tests.
- Deploying `gh-pages` or cutting a release.
- Deep dark-mode theming; the site deliberately uses the light Tolaria-style palette.
- Rewriting `media/readme/` assets or the README (they already use feature-tour-based media).

## Testing

- Layer: documentation/build check — `npm run docs:build` plus static content/asset checks and local preview review.
- Proof:
  - AC-001: `npm run docs:build` and local `npm run docs:preview` review at 1440px and mobile width.
  - AC-002: `rg -n -i "RBC|royal|payment|leadership|bank" docs/site` (excluding build caches) returns no matches; asset references match files in `docs/site/shots` and `docs/site/public/landing`.
  - AC-003: `npm run docs:build` dead-link check plus sidebar/rewrite review.
  - AC-004: `node --check scripts/docs-screenshots/capture.js scripts/docs-screenshots/lib.js` and capture output review; `docs:screenshots` script exists.
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `docs/site/.vitepress/config.mts` | New routes, sidebar, light appearance, SEO and metadata |
| `docs/site/.vitepress/theme/FlowHome.vue`, `DocsHome.vue`, `InstallCommand.vue`, `CopyCommand.vue`, `custom.css`, `index.ts` | Rewritten landing, docs home, install/copy components and light theme |
| `docs/site/index.md`, `docs/site/docs/index.md` | Home entry pages |
| `docs/site/01.start/*`, `02.writing/*`, `03.diagrams/*`, `04.ai/*`, `05.knowledge/*`, `06.integrations/*`, `07.reference/*`, `10.releases/*` | Rewritten documentation pages and new feature-tour/forms pages |
| `docs/site/public/landing/*`, `docs/site/shots/*` | Fresh feature-tour screenshots, posters and demo videos |
| `docs/site/public/favicon.svg` | Updated blue Flow mark |
| `scripts/docs-screenshots/lib.js`, `capture.js`, `README.md` | Repeatable feature-tour capture pipeline |
| `package.json` | `docs:screenshots` script |
| `CHANGELOG.md` | Unreleased note for the docs-site rewrite |
| `specs/216-docs-site-open-source/*` | Spec, plan, tasks and checklist |
