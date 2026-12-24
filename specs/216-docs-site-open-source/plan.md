# Implementation Plan: docs-site-open-source

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-24

## Approach

- Rewrite the VitePress landing and docs theme around a light blue Tolaria-style design: `FlowHome.vue` owns the marketing page, `DocsHome.vue` the documentation landing, `InstallCommand.vue` and `CopyCommand.vue` the copyable install rows, and `custom.css` the site-wide light tokens.
- Rewrite every documentation page for an open-source audience, add `Feature tour` and `Forms & HTML outlines` pages, and route them through `config.mts` rewrites, sidebar, nav and per-page descriptions.
- Replace the stale macOS/payments capture scripts with `scripts/docs-screenshots/lib.js` + `capture.js`: copy `flow-feature-tour` to a temp workspace, drive VS Code through Playwright Electron, save WebP screenshots, and record MP4 demo loops with `ffmpeg gdigrab` (Windows) trimmed/encoded by ffmpeg.
- Remove all old payment/RBC images and verify the build, link resolution, asset references and responsive layout in local preview.

## Architecture and contracts

- Documentation-only site change: no extension host/webview code, message types, persistence or package APIs change.
- VitePress `buildEnd` still copies `flow-assets`; install scripts still fetch `downloads/latest.vsix`; existing public doc URLs are preserved and two new routes are added (`/docs/start/feature-tour`, `/docs/documents/forms-and-outlines`, with Office files moved to `/docs/documents/office-files`).
- Capture tool is a repo script, not part of the extension bundle; it requires `npm run build:debug`, VS Code, the sibling `flow-feature-tour` repo (or `FLOW_FEATURE_TOUR_ROOT`) and `ffmpeg`.

## Files and layers

- `docs/site/.vitepress/config.mts`, `docs/site/.vitepress/theme/*`, `docs/site/index.md`, `docs/site/docs/index.md` — site/theme; verified by `npm run docs:build` and preview.
- `docs/site/**/*.md` — user documentation; verified by build dead-link checks and review.
- `docs/site/public/landing/*`, `docs/site/shots/*` — media captured from feature-tour; verified by reference checks and preview.
- `scripts/docs-screenshots/{lib.js,capture.js,README.md}` — capture tool; verified by `node --check` and a real capture run.
- `package.json` — adds `docs:screenshots`; `CHANGELOG.md` — unreleased entry; `specs/216-docs-site-open-source/*` — this record.

## Risks and out of scope

- Video capture uses Windows `ffmpeg gdigrab` and is documented as Windows-only; screenshots remain cross-platform.
- `flow-feature-tour` must exist beside the repo or via `FLOW_FEATURE_TOUR_ROOT`; the script tells the user how to fetch it when missing.
- GitHub Pages deployment, release publishing, runtime product changes and dark-mode theming are out of scope.
