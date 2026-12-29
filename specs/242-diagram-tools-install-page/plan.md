# Implementation Plan: diagram-tools-install-page

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-29

## Approach

- Reuse the existing `CopyCommand` theme component and VitePress rewrite/sidebar conventions; add one `DiagramToolsInstall.vue` component with three ARIA tabs and one markdown page.
- Serve the two installer scripts from `docs/site/public/` after reviewing them against shipped behaviour and fixing shell/PowerShell defects; keep the scripts idempotent and user-scope where supported.
- Write copy against the shipped v2026.12.2701 code: Doctor is in Flow settings, not a CLI command, and only certain diagram CLIs are reported.

## Architecture and contracts

- No extension host, webview message, setting or storage contract changes.
- Browser state: one localStorage key (`flow.diagramTools.os`) stores the selected OS tab; failures fall back to user-agent detection and the macOS default.
- Site wiring: `config.mts` adds the markdown rewrite and sidebar link; `theme/index.ts` registers the global component; VitePress already supplies per-page meta, JSON-LD, sitemap and the single GoatCounter script.

## Files and layers

- `docs/site/public/install-tools.sh` and `install-tools.ps1`: static site scripts; verified by parse checks, dry-run smoke and byte diff against built output.
- `docs/site/.vitepress/theme/DiagramToolsInstall.vue`: theme component; verified by `npm run docs:build` and built-HTML assertions.
- `docs/site/04.ai/04.diagram-tools.md`: markdown page; verified by built-HTML/sitemap assertions and truthfulness grep.
- `docs/site/.vitepress/config.mts` and `docs/site/.vitepress/theme/index.ts`: route/sidebar and component registration; verified by build and built-HTML assertions.
- `specs/242-diagram-tools-install-page/*`: spec process artifacts; verified by `lint:specs`.

## Risks and out of scope

- Full gate runs for this branch because the scripts and theme files are not markdown-only documentation; docs site deploy must wait for the finish token and merge to develop.
- APPSERV root has no GitHub credential, so branch and develop pushes use a SHITBOX temp-clone relay without touching the main checkout's staged Phase 0 files.
- No extension publish, version bump, Doctor change or Flow CLI diagram-rendering change.
