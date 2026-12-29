# Feature Specification: docs-phase0-leaks

**Spec**: `241-docs-phase0-leaks`
**Mockup**: `(manual)`
**Created**: 2026-12-29
**Status**: Implemented (2026-12-28)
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

- **Goal**: close the Phase 0 docs leaks approved by Kamran on 2026-12-28: retitle the get-started page to the current Flow Studio name, compress `media/readme/graph.gif` under 1.5 MB at the same path, and publish the Obsidian-alternative guide with honest comparison intact.
- **Scope**: `docs/site/` frontmatter, H1s, body old-name references, guide page, rewrite/sidebar/links; `media/readme/graph.gif`; `specs/241-docs-phase0-leaks/`; docs-tier process evidence, gate through the FIFO queue, merge/push develop, `release-docs` deploy and live checks.
- **Assumptions / exclusions**: no extension publish, version bump or GitHub Release; no Flow Sheets claim in the guide; no employer-name, user-count or superlative claims; Word/PowerPoint remain read-only viewers; AI stays off by default; `CREDENTIALS.env` never read; no model switch or spending change. Roadmap and hero media are out of scope.
- **Confirmed paraphrase**: execute the Phase 0 brief now (spec 235 P0 done, history rewrite complete, queue clear), starting from `develop` `26a9818`, preserving local commits, and asking only on scope, spending, destructive or publish decisions.

## Approaches considered

- **Option 1**: publish the draft with its absolute `https://kamransethi.github.io` internal links and 108-command count. Rejected: stale count (package.json has 109), fragile absolute site links, and VitePress already rewrites relative links.
- **Option 2**: retitle and publish with minimal edits; compress the GIF with ffmpeg palettegen/paletteuse at 800 px wide, 8 fps and 32 colours. Chosen: smallest complete change that meets the size target with legible frames and keeps the same path/format.
- **Option 3**: replace the GIF with a poster image or video. Rejected: brief requires a GIF at the same path so listing image URLs keep working.

## Problem

The docs site still titles the get-started page with the old display name "Flow Markdown Editor", the README knowledge-graph GIF is 3,409,220 bytes, and the approved Obsidian-alternative comparison exists only as a draft on the Desktop with an unpublished editorial appendix.

## User scenarios

- A visitor searching for the current product name lands on the get-started page titled with Flow Studio and can install from the same routes and commands.
- A Marketplace, Open VSX or GitHub visitor on a slow connection loads the compressed knowledge-graph GIF without a broken image.
- A developer comparing Flow with Obsidian reads a published guide with honest concessions, a disclosure line, verified counts, install CTAs and links to related guides; crawlers see one verification meta, one GoatCounter script and the guide in the sitemap.

## Requirements

- **FR-001**: Retitle `docs/site/01.start/01.get-started.md` title/H1/description and body to the current Flow Studio name; keep install routes, commands and links unchanged; replace other old-name references in `docs/site/**` frontmatter/H1s/UI copy; report deliberate exclusions.
- **FR-002**: Compress `media/readme/graph.gif` to under 1.5 MB at the same path as an animated GIF; report before/after bytes, dimensions and frame count; verify the raw GitHub URL returns 200 after push and Marketplace/Open VSX listings reference/render the image.
- **FR-003**: Publish the Obsidian-alternative guide at `/docs/guides/obsidian-alternative-vs-code` with the draft comment header and editorial appendix removed, honest comparison and disclosure intact, date updated to publish date, verified counts/claims or softened, optional accurate CLI/MCP sentence with link, no Flow Sheets claims, install CTAs near top and bottom, internal links, sidebar/nav placement, links from knowledge page and get-started Next steps, and sitemap growth from 17 to 18 URLs.
- **FR-004**: Follow the harness spec process proportionately: scaffold `specs/241-docs-phase0-leaks/`, record verification evidence, run built-HTML assertions, gate through the FIFO queue, merge/push develop 0 ahead/0 behind, deploy docs via the `release-docs` workflow and live-verify the new pages.

## Clarifications

- None; the brief fixes scope, honesty rules and sequencing. Spec 235 P0, history rewrite, v0 panel, walkthrough/changelog/VSIX audit and lockfile fix are already finished/pushed, so Phase 0 runs now.

## Acceptance criteria

- **AC-001** (FR-001): Built get-started title is `Install Flow Studio: Visual Markdown Editor for VS Code | Flow` (H1 and description updated, description <=160 chars); no `Flow Markdown Editor` remains in built get-started, releases, docs home, homepage or JSON-LD; Marketplace/Open VSX links and install commands unchanged.
- **AC-002** (FR-002): `media/readme/graph.gif` is under 1,500,000 bytes (reported from 3,409,220 bytes), remains an animated GIF at the same path with reported dimensions/frame count; post-push raw GitHub URL returns 200 and Marketplace/Open VSX listing HTML references the image URL.
- **AC-003** (FR-003): Built guide exists at `/Flow/docs/guides/obsidian-alternative-vs-code` with correct title/H1/description, no draft header or appendix, no forbidden claims, honest comparison/disclosure sections intact, 109 commands / 12 custom editors / 19 language-model tools, CLI/MCP 2701 sentence with `/docs/ai/cli` link, read-only Word/PowerPoint wording, internal links, two Marketplace + two Open VSX install links with `data-goatcounter-event`, sidebar entry, links from knowledge page and get-started Next steps; built sitemap has 18 URLs including the guide.
- **AC-004** (FR-004): `npm run docs:build` passes; built-site assertion script passes every page (one GSC meta and one GoatCounter script each, homepage retains 5 install-click attributes); `npm run acceptance:verify` refreshes spec 224 evidence for the FlowHome.vue change; gate passes through the FIFO queue; feature finish merges/pushes develop 0/0; `release-docs` workflow run succeeds; live checks show guide 200 with title/H1, get-started 200 with new title, live sitemap 18 URLs, one GSC meta and one GoatCounter script on the guide and new pages.

## Out of scope

- Extension publish, version bump, Marketplace/Open VSX upload, tag or GitHub Release.
- Flow Sheets claims in the guide, new comparison/tutorial pages beyond the approved guide, hero media for the guide, social-preview upload.
- Owner-side GoatCounter/Search Console actions, custom domain, robots.txt, credentials/`CREDENTIALS.env`, model or spending changes.

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?` — docs site build + assert-based built-HTML/sitemap checks + image metadata + live HTTP checks + `npm run gate`.
- Proof: `npm run docs:build`; `node specs/241-docs-phase0-leaks/verify-built-site.cjs` (AC-001, AC-003, AC-004); `ffprobe`/file byte checks and post-push raw/listing checks (AC-002); `npm run acceptance:verify -- specs/224-docs-hero-alive-lines/acceptance/docs-hero-alive-lines.md`; `npm run gate`; live URL/sitemap checks after deploy (AC-004).

## Files

| File | Role |
| --- | --- |
| `docs/site/01.start/01.get-started.md` | New Flow Studio title/H1/description/body and guide link in Next steps |
| `docs/site/10.releases/index.md` | Description old-name update |
| `docs/site/05.knowledge/01.knowledge-and-views.md` | Internal link to the guide |
| `docs/site/08.guides/01.obsidian-alternative-vs-code.md` | Published Obsidian-alternative guide |
| `docs/site/.vitepress/config.mts` | Guide rewrite/sidebar, JSON-LD name, guide route |
| `docs/site/.vitepress/theme/DocsHome.vue` | Docs home H1 Flow Studio |
| `docs/site/.vitepress/theme/FlowHome.vue` | Marketplace install tab old-name copy |
| `docs/site/.vitepress/theme/InstallCommand.vue` | Install script note old-name copy |
| `media/readme/graph.gif` | Compressed knowledge-graph GIF |
| `specs/224-docs-hero-alive-lines/acceptance/docs-hero-alive-lines.evidence.json` | Refreshed production-surface hash |
| `specs/241-docs-phase0-leaks/*` | Spec, plan, tasks, checklist, verification evidence and built-site assertion script |
