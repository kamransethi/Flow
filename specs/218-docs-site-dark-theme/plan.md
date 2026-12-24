# Implementation Plan: docs-site-dark-theme

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-24

## Approach

- Replace the light blue/white tokens in `docs/site/.vitepress/theme/custom.css` with a dark Cupertino palette (black page, charcoal cards, `#f5f5f7` text, Apple blue `#0a84ff`/`#2997ff`, cyan highlights and Cupertino system tones), and force VitePress dark mode via `transformHtml` adding `class="dark"` to `<html>` so default components, syntax colours and search use dark styling.
- Re-skin `FlowHome.vue`, `DocsHome.vue`, `InstallCommand.vue` and `CopyCommand.vue` with the same palette: dark blue-black gradient hero with subtle glows, glass controls, hairline cards, Apple traffic-light window chrome and deep blue CTA.
- Switch the capture defaults in `scripts/docs-screenshots/lib.js` to VS Code `Default Dark Modern`, Flow `theme: dark`, `themePreset: cupertino-crisp` and dark video fades; recapture every screenshot, poster and demo clip from `flow-feature-tour`.
- Build and run a Playwright review across all routes at desktop and mobile widths, checking console/network errors, horizontal overflow, broken or mostly-white assets, interaction flows and screenshots; fix findings and rerun.
- Record the visual review and cost row in the spec folder; verify with docs build, content lints and the gate.

## Architecture and contracts

- Documentation-only site change: no extension host, webview, message types, persistence or package APIs change.
- `appearance: false` remains, with a fixed dark theme; `transformHtml` adds `dark` to the root HTML element in built and dev pages, matching VitePress's dark variable and syntax-highlight contract.
- Capture tooling stays a local repo script; dark defaults apply to all future captures unless overridden via the existing `settings` option.

## Files and layers

- `docs/site/.vitepress/theme/*`, `docs/site/.vitepress/config.mts` — site theme and metadata; verified by `npm run docs:build` and Playwright review.
- `scripts/docs-screenshots/lib.js`, `scripts/docs-screenshots/README.md` — capture tooling; verified by running the capture and checking output.
- `docs/site/public/landing/*`, `docs/site/shots/*` — media; verified by luminance review and Playwright asset checks.
- `specs/218-docs-site-dark-theme/*` — spec, plan, tasks, visual review and cost row.

## Risks and out of scope

- Video capture relies on Windows `ffmpeg gdigrab` and a foreground window, documented in the capture README.
- Recapturing in dark mode changes the media palette to match the site; document/PDF canvases inside Office viewers remain white by nature.
- Deployment, release publishing, a theme toggle and product runtime changes are out of scope.
