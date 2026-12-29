# 2026-12-28 docs-phase0-leaks

- Completed Phase 0 docs leaks: retitled get-started and remaining old-name references to Flow Studio; compressed `media/readme/graph.gif` from 3,409,220 to 1,358,020 bytes (800x451, 95 frames); published `/docs/guides/obsidian-alternative-vs-code` with honest comparison intact, sidebar/link wiring and sitemap 18 URLs.
- Evidence in `specs/241-docs-phase0-leaks/verification.md` and `verify-built-site.cjs`; spec 224 acceptance hash refreshed for FlowHome.vue.
- Full gate green on `32adf91` (`build:debug`, `lint:all`, `test`, `test:playwright:smoke`, `test:e2e:smoke`); finish merged into `develop` (`5c697c8`, cost row `chore(state): record the cost of docs-phase0-leaks`); pushed 0 ahead/0 behind via SSH after an HTTPS 401; `release-docs` run `52450647608` succeeded and live checks passed (guide/get-started 200 with new titles, sitemap 18, one GSC meta + one GoatCounter script per page, guide 4 install-click attrs, raw `graph.gif` 200 at 1,358,020 bytes, Marketplace/Open VSX still reference the `develop` raw URL).
- No extension publish, version bump or GitHub Release; `CREDENTIALS.env` never read; model/spending unchanged.
