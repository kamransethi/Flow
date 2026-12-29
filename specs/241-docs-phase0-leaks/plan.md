# Implementation Plan: docs-phase0-leaks

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-29

## Approach

- Retitle the get-started frontmatter title/description, H1 and Marketplace body wording to Flow Studio; update the same old display name in the releases description, docs home H1, homepage install tab copy, install-script note and JSON-LD `name`, leaving install routes, commands and links unchanged.
- Re-encode `media/readme/graph.gif` with ffmpeg palettegen/paletteuse: 800x451, 8 fps (95 frames), 32 colours, bayer dithering scale 5, infinite loop, same path.
- Publish the guide from the Desktop draft: strip the HTML comment header and editorial appendix, update the wrote-on date to 2026-12-28, use relative `/docs/...` internal links, verify counts against `package.json` (109 commands, 12 custom editors, 19 LM tools), add the CLI/MCP 2701 sentence and link, soften Cursor/Windsurf wording to Open VSX editors, and add install CTAs with `data-goatcounter-event` attributes.
- Wire the page: VitePress rewrite `08.guides/01.obsidian-alternative-vs-code.md` → route `/docs/guides/obsidian-alternative-vs-code`, Guides sidebar group, knowledge-page paragraph link and get-started Next steps bullet.
- Verify with `npm run docs:build`, `specs/241-docs-phase0-leaks/verify-built-site.cjs`, `ffprobe`, spec 224 acceptance refresh, gate, finish/push, `release-docs` workflow dispatch and live HTTP checks.

## Architecture and contracts

- None beyond the docs site. VitePress derives the sitemap from pages, so adding one page grows 17 → 18 URLs; `transformHead` continues to inherit meta/OG/Twitter/canonical/JSON-LD; production-only head injection keeps one GSC meta and one GoatCounter script per page.
- `data-goatcounter-event` on the guide's raw HTML install anchors reuses the guarded click listener in `theme/index.ts`.

## Files and layers

- `docs/site/**` (Markdown + VitePress config/theme): content and metadata; verified by docs build + built-site assertions.
- `media/readme/graph.gif`: static listing asset; verified by bytes/ffprobe and live raw/listing checks.
- `specs/241-docs-phase0-leaks/` + refreshed spec 224 acceptance evidence: process and verification records; verified by `lint:specs`, `lint:acceptance` and the gate.

## Risks and out of scope

- Compressing the GIF reduces dimension from 1000x564 to 800x451 and frame rate 10 → 8 fps; sampled frames stayed legible at README display size. The brief allows dimension reduction and palette optimisation.
- Marketplace/Open VSX listing HTML rendering depends on their caches reading the `develop` raw URL; verified from the live listing HTML after push.
- No extension publish, version bump, GitHub Release, hero media, Flow Sheets claim, credentials read, model switch or spending change.
