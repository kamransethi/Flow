# Feature Specification: docs-site-dark-theme

**Spec**: `217-docs-site-dark-theme`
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

- **Goal**: Dress the whole Flow docs site in a professional dark theme using a Cupertino/Apple-like palette, recapture the feature-tour screenshots and demo videos in the matching dark Flow theme so no media looks white or blank against it, run a Playwright-based visual and flow review of every page, and fix what that review finds.
- **Scope**: `docs/site/.vitepress/theme/custom.css`, `FlowHome.vue`, `DocsHome.vue`, `InstallCommand.vue`, `CopyCommand.vue`, `docs/site/.vitepress/config.mts`; `scripts/docs-screenshots/lib.js` capture defaults; all images and videos in `docs/site/public/landing/` and `docs/site/shots/`; a Playwright visual review of every docs route at desktop and mobile sizes; spec artifacts.
- **Assumptions / exclusions**: No product runtime changes, no content rewrite beyond the theme and media, no GitHub Pages deploy or release; the site stays a fixed dark theme (no theme toggle), matching the previous fixed light theme.
- **Confirmed paraphrase**: The owner asked for the site to be dressed in a dark theme using the Cupertino Apple-like colour scheme, looking professional, and asked for a visual Playwright-based review of the site because some screenshots looked white and the site's look and flow needed checking.

## Approaches considered

- **Option 1**: Keep the existing light screenshots and only darken the website CSS.
- **Option 2**: Re-theme the site dark with a Cupertino/Apple palette and recapture all feature-tour media in VS Code dark + Flow `cupertino-crisp` dark theme, so the product media and the site share one visual language.
- **Chosen**: Option 2. It removes the white/blank screenshot problem at the source and gives the site a cohesive, professional dark identity.

## Problem

The site had a light blue/white theme built on Tailwind-like slate colours and bright blue bands. Its screenshots and demo videos were captured in a light VS Code and light Flow theme, so several images read as large white rectangles on the page, and the overall look did not feel like a polished Apple-style dark product site. The owner also wanted a real browser review of every page and interaction rather than visual claims from the source code alone.

## User scenarios

- As an open-source visitor, I want a dark, calm, Cupertino-style landing page with clear hierarchy and blue accents so the product looks professional and trustworthy.
- As a reader of the docs, I want dark navigation, sidebar, search, code blocks, tables and callouts that stay readable and consistent with the home page.
- As a visitor scanning features, I want the screenshots and demo videos to match the dark site and show real product detail instead of white or near-blank frames.
- As a mobile visitor, I want the landing page, docs navigation, install tabs and content to fit the viewport without overlap or clipped text.
- As a maintainer, I want a repeatable Playwright review that checks routes, flows, overflow, broken assets and mostly-white images.

## Requirements

- **FR-001**: The site theme (`custom.css`, `FlowHome.vue`, `DocsHome.vue`, `InstallCommand.vue`, `CopyCommand.vue`) shall use a dark Cupertino/Apple palette: black and elevated charcoal surfaces, hairline borders, `#f5f5f7` primary text, secondary grey text, Apple system blue `#0a84ff`/`#2997ff` accents, Cupertino system green/orange/purple/red icon tones, system UI typography and Apple-style rounded glass controls.
- **FR-002**: The VitePress config shall render every page with the dark colour scheme (`html.dark`, dark `theme-color` and `color-scheme` metadata) so VitePress components, code-block syntax colours and the local search modal use dark styling.
- **FR-003**: Every landing and docs screenshot and video shall be captured from `flow-feature-tour` in VS Code `Default Dark Modern` with Flow `theme: dark` and `themePreset: cupertino-crisp`, and video fades shall use a dark colour; `scripts/docs-screenshots/lib.js` shall carry those defaults.
- **FR-004**: A Playwright-based visual review shall cover every route at desktop (1440x900) and mobile (390x844) widths for console errors, failed requests, horizontal overflow, clipped text, broken images/videos and mostly-white images, and exercise the home install tabs, copy button, docs image lightbox, mobile navigation menu, search dialog and video playback.
- **FR-005**: The site's existing open-source copy, routes, sidebar, install options and feature claims shall remain unchanged; only theme, metadata and media change, and `npm run docs:build` shall resolve all internal links and assets.

## Clarifications

- None.

## Acceptance criteria

- **AC-001** (FR-001, FR-002): `npm run docs:build` succeeds; built pages contain `html class="dark"` and dark background/colour variables; Playwright computed styles show dark body/nav/sidebar/code surfaces and no light-theme remnants on home, docs home and content pages.
- **AC-002** (FR-003): All files in `docs/site/public/landing/` and `docs/site/shots/` are recaptured from the dark Cupertino Flow theme; `scripts/docs-screenshots/lib.js` defaults are `Default Dark Modern`, `flow.theme: dark`, `flow.themePreset: cupertino-crisp`; capture tool exits without failures.
- **AC-003** (FR-004): A Playwright review script runs every route at desktop and mobile, reports zero console/page/request errors, zero horizontal overflow, zero broken images/videos and no unintended extra mostly-white images, and its interaction checks pass for install tabs, copy feedback, lightbox open/close, mobile nav, search and video playback (with a visual review of the captured screenshots).
- **AC-004** (FR-005): `npm run docs:build` dead-link check passes and the docs copy/routes/sidebar are unchanged apart from dark-theme styling; `npm run lint:all` and `npm run gate` pass.

## Out of scope

- Changes to the Flow extension runtime, webview, tests or package APIs.
- Rewriting marketing or documentation prose; the only content edits are those the visual review finds necessary to look/flow correctly.
- Adding a light/dark theme switch; the site stays dark-only.
- Deploying the site or cutting a release.

## Testing

- Layer: documentation/build check with a browser visual review (`harness/docs/TESTING.md § Which layer verifies your change?`).
- Proof:
  - AC-001/AC-004: `npm run docs:build`, `npm run lint:docs`, `npm run lint:specs`, `npm run lint:all`.
  - AC-002: `node scripts/docs-screenshots/capture.js all` and image luminance checks across `docs/site/public/landing/` and `docs/site/shots/`.
  - AC-003: Playwright script reviewed in `specs/217-docs-site-dark-theme/visual-review.md` (routes, interactions, overflow, errors, asset health) against `npm run docs:preview`.
  - `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `docs/site/.vitepress/theme/custom.css` | Dark Cupertino site-wide theme tokens and VitePress overrides |
| `docs/site/.vitepress/theme/FlowHome.vue` | Dark landing page styling |
| `docs/site/.vitepress/theme/DocsHome.vue` | Dark documentation home styling |
| `docs/site/.vitepress/theme/InstallCommand.vue`, `CopyCommand.vue` | Dark install/copy controls |
| `docs/site/.vitepress/config.mts` | Dark HTML class and colour-scheme/theme-color metadata |
| `scripts/docs-screenshots/lib.js`, `README.md` | Dark Cupertino capture defaults and documentation |
| `docs/site/public/landing/*`, `docs/site/shots/*` | Recaptured dark Flow screenshots, posters and videos |
| `specs/217-docs-site-dark-theme/*` | Spec, plan, tasks, visual review and cost row |
