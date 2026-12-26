# Implementation Plan: docs-seo-analytics

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-26

## Approach

- Keep VitePress as the single source of truth: enable `cleanUrls: true` and native `sitemap` with hostname `https://kamransethi.github.io/Flow/`.
- Move per-page metadata into frontmatter (`title`, `description`) and have `transformHead` emit matching meta description, OG/Twitter title/description, canonical, and JSON-LD. Use the resolved `title` argument so `titleTemplate: false` pages stay correct.
- Serve one on-site 1200x630 PNG generated from the existing hero asset; point `og:image`/`twitter:image` at it.
- Keep analytics gated to production builds and non-empty constants: `GOOGLE_SITE_VERIFICATION` stays `5rgalADCgoumRJycCzCCaBg8PsuD6pjJSmER9DIwo_4`; follow-up 2026-12-26 sets `GOATCOUNTER_CODE = 'flowdocs'` so each built page gets one standard async GoatCounter embed (`https://flowdocs.goatcounter.com/count`, `https://gc.zgo.at/count.js`).
- Add visible static install-route anchors in `FlowHome.vue` (SSR, no tab state) with `data-goatcounter-event`, plus a guarded click listener in `theme/index.ts`.
- Link the live website privacy page from the docs sidebar, VitePress footer and homepage footer; keep it in the 16-URL sitemap and document robots/placement decisions in `verification.md`.

## Architecture and contracts

- No extension host, webview, message type, settings or dependency changes. Docs site only.
- `theme/index.ts` reads `window.goatcounter?.count` optionally; install-click events call `window.goatcounter.count({ path: 'event:<name>', title, event: true })` once the embed is present.
- `config.mts` exports a Vite config function so `command === 'build'` gates analytics tags; dev/preview never emit them.

## Files and layers

- `docs/site/.vitepress/config.mts`: sitemap, cleanUrls, head/transformHead, JSON-LD, analytics constants (`GOATCOUNTER_CODE = 'flowdocs'`), sidebar/footer privacy links, privacy rewrite.
- `docs/site/.vitepress/theme/index.ts`: guarded install-click helper.
- `docs/site/.vitepress/theme/FlowHome.vue`: SSR install links, data attributes, homepage footer privacy link, small CSS addition; hero lines/reduced-motion untouched.
- `docs/site/.vitepress/theme/DocsHome.vue`: docs-index H1.
- `docs/site/**/*.md`: frontmatter titles/descriptions, H1s, cross-links, Marketplace link, live `07.reference/03.website-privacy.md`.
- `docs/site/public/og-image.png`: generated 1200x630 PNG.
- `specs/225-docs-seo-analytics/`: spec, plan, tasks, checklist, verification.

## Risks and out of scope

- GitHub Pages must serve extensionless URLs; verified live before and after deploy (both extensionless and `.html` return 200).
- Sitemap `lastmod` relies on full git history; `release-docs.yml` already uses `fetch-depth: 0`.
- No accounts, tokens, placeholder tracking, extension publish, custom domain, robots.txt or new content pages. GoatCounter email verification and API token stay owner-side; no credential handling in this change.
