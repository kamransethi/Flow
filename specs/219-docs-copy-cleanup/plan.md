# Implementation Plan: docs-copy-cleanup

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-25

## Approach

- Install `stop-slop` globally, then edit each prose string in `docs/site/` in place. Keep facts, routes, commands and page structure unchanged.

## Architecture and contracts

- None. Copy-only changes in the static VitePress site; no runtime or message contracts touched.

## Files and layers

- `docs/site/.vitepress/theme/FlowHome.vue`, `DocsHome.vue`, `InstallCommand.vue`, `config.mts`, `docs/site/index.md` and the Markdown pages under `docs/site/`.
- Test layer: `npm run docs:build` dead-link and build check, existing doc/spec lints, manual browser look at the preview.

## Risks and out of scope

- Risk: rewording could change a technical claim; edits were limited to wording, with commands, setting names and feature descriptions kept intact.
- Out of scope: theme, layout, media, extension runtime, GitHub push/deploy.
