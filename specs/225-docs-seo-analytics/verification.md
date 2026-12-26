# Verification — docs-seo-analytics

Date: 2026-12-26
Branch/worktree: `docs-seo-analytics` (`.opencode/worktrees/docs-seo-analytics`, base `develop` `ec6b414`)
Owner approval: Kamran, 2026-12-26 — free stack Google Search Console + GoatCounter; technical foundation only.

## Fact-check of audit findings against code

| # | Finding | Fact-check result |
| --- | --- | --- |
| 1 | No `sitemap.xml` (404) | Confirmed: `docs/site/.vitepress/config.mts` had no `sitemap`; live `/Flow/sitemap.xml` returned 404. `release-docs.yml` already has `fetch-depth: 0` (no workflow change needed). |
| 2 | Same 265-char global description on all 15 pages; frontmatter only reached `og:description` | Confirmed: global `SITE_DESCRIPTION` was 265 chars, `head` emitted one `meta name="description"`, and `transformHead` only set `og:description`. |
| 3 | Generic titles/H1s ("Writing \| Flow") | Confirmed: pages had no frontmatter `title` and generic H1s; homepage `og:title` also got a duplicate `\| Flow` suffix. |
| 4 | Canonical absolute URLs incl `/Flow/` | Partially present: canonical existed and was extensionless, but internal links and built files used `.html` (`cleanUrls` off). Live GitHub Pages returned 200 for both `/Flow/docs/writing/writing` and `/Flow/docs/writing/writing.html`. |
| 5 | OG/Twitter global only; mutable `develop` raw image | Confirmed: `og:image`/`twitter:image` pointed at `raw.githubusercontent.com/.../develop/.../hero.webp`; no image width/height/alt/type; Twitter title/description were global. |
| 6 | No JSON-LD | Confirmed: no `application/ld+json` in built HTML; no visible FAQ exists. |
| 7 | Install links hidden behind tab state | Confirmed: only the active Marketplace tab rendered in SSR; Open VSX was not in the homepage SSR HTML; get-started Marketplace mention was plain text. |
| 8 | Internal linking and image alt | Confirmed: cross-links existed in "Next steps"; content images already had descriptive alt text. Added a few in-body links; no alt gaps found (decorative logo/favicon use `alt=""`). |
| 9 | Analytics-ready hooks | Confirmed absent; added empty constants, production-only head injection, SSR install data attributes and guarded click helper. |
| 10 | Privacy note | Confirmed absent; added unlinked draft page. |
| 11 | Robots | Confirmed no `robots.txt`; deliberately not added (see below). |

## Implementation notes

- `cleanUrls: true` aligns internal links, canonical and sitemap on extensionless URLs. GitHub Pages serves the built `.html` files at extensionless paths; `.html` paths also still return 200 (tested live before deploy).
- `sitemap: { hostname: 'https://kamransethi.github.io/Flow/' }` emits 16 URLs, each containing `/Flow/` once, extensionless and canonical-aligned. `lastUpdated: true` supplies `lastmod` from git history; `release-docs.yml` already uses `fetch-depth: 0`.
- Per-page frontmatter `title`/`description` drive `<title>`, meta description, `og:title`/`og:description`, `twitter:title`/`twitter:description`, canonical and JSON-LD. Global default description is 136 chars; all page descriptions are ≤160 chars.
- OG/Twitter image is on-site `https://kamransethi.github.io/Flow/og-image.png` (1200x630 PNG generated from `docs/site/public/landing/hero.webp` with a dark overlay and title text). Width, height, type and alt are emitted; no `raw.githubusercontent.com` URL remains.
- JSON-LD: `SoftwareApplication` on the homepage (name, `DeveloperApplication`, macOS/Windows/Linux, free `Offer` price 0 USD, GitHub latest release `downloadUrl`, AGPL-3.0 licence, `softwareRequirements` VS Code 1.95+, `sameAs` GitHub/Marketplace/Open VSX; no ratings). Docs pages emit `BreadcrumbList` + `TechArticle`; no `FAQPage` because no visible FAQ exists.
- SSR install links: homepage `#download` now has a visible "Direct links" row with Marketplace, Open VSX, GitHub repository and `.vsix` anchors plus `data-goatcounter-event` attributes; the active install button also carries a data attribute. Get-started Marketplace mention is a link.
- Analytics constants in `docs/site/.vitepress/config.mts`: `GOOGLE_SITE_VERIFICATION = '5rgalADCgoumRJycCzCCaBg8PsuD6pjJSmER9DIwo_4'` (owner follow-up 2026-12-26 for the Search Console URL-prefix property `https://kamransethi.github.io/Flow/`; Verify not yet clicked) and `GOATCOUNTER_CODE = ''` (GoatCounter signup not confirmed; no account/password created). Head entries are added only when non-empty and only when `command === 'build'` (dev/preview never emit them). `theme/index.ts` listens for `[data-goatcounter-event]` clicks and calls `window.goatcounter?.count?.({ path: 'event:<name>', title, event: true })`; without the script it is a no-op.
- Privacy draft: `docs/site/07.reference/03.website-privacy.md` builds at `/Flow/docs/reference/website-privacy`. It is **not** linked in nav, sidebar or footer. Wording is conditional ("Analytics runs only when a site code is configured. When enabled, ...") and names cookieless aggregate counting, no cookies/personal data/sale/ads, GitHub Pages hosting and opt-out by blocking. **Owner placement decision:** keep unlinked until analytics is enabled, then decide whether to link it from the footer or the Settings & privacy page.
- Robots: no `/Flow/robots.txt` was added. Crawlers read `https://kamransethi.github.io/robots.txt` (host root), not a project-subpath file, so a `/Flow/robots.txt` would have no effect. **Owner decision:** if crawl directives are needed, add a root user-site `robots.txt` or move to a custom domain; both are out of scope here.
- Hero lines/reduced-motion: `FlowHome.vue` changes are limited to the install section markup/CSS and data attributes; the hero SVG, keyframes and reduced-motion rules are unchanged.

## Pre-gate checks

| Check | Result |
| --- | --- |
| `npm run docs:build` | Pass (Vitepress build complete, sitemap generated) |
| Built-site assertion script (all 16 pages + sitemap + JSON-LD + SSR links + alt + exact GSC meta + no GoatCounter script) | Pass: 16 pages, 16 sitemap URLs; unique titles/descriptions/canonicals; all descriptions ≤160; canonical == `og:url`; OG/Twitter match per page; on-site 1200x630 OG image; homepage `SoftwareApplication`; docs `BreadcrumbList` + `TechArticle`; exact `<meta name="google-site-verification" content="5rgalADCgoumRJycCzCCaBg8PsuD6pjJSmER9DIwo_4">` on every page; no GoatCounter script; no `raw.githubusercontent.com`; no `.html` internal links; no `robots.txt` |
| Built HTML sample (home + writing + get-started + website-privacy) | Inspected: per-page title/meta/canonical/OG/Twitter/JSON-LD; homepage SSR install anchors present; get-started Marketplace link present |
| Live GitHub Pages before deploy | `/Flow/docs/writing/writing` 200, `/Flow/docs/writing/writing.html` 200, `/Flow/sitemap.xml` 404 (expected before deploy) |
| `npm run lint:docs` / `npm run lint:specs` | Pass |
| `npm run acceptance:verify -- specs/224-docs-hero-alive-lines/acceptance/docs-hero-alive-lines.md` | Pass; refreshed spec 224 evidence production-surface hash for `FlowHome.vue` (screenshots unchanged, hero lines/reduced-motion unchanged) |

## Owner follow-up (2026-12-26)

Pepper relayed Kamran's follow-up before finish/merge/push/deploy: the Search Console URL-prefix property `https://kamransethi.github.io/Flow/` was added (Verify not yet clicked), with exact public embed value `5rgalADCgoumRJycCzCCaBg8PsuD6pjJSmER9DIwo_4`. Set only `GOOGLE_SITE_VERIFICATION` to that value; `GOATCOUNTER_CODE` remains empty because GoatCounter signup is not confirmed and no account/password was created. Rebuilt docs and re-ran the built-site assertions: every page now contains the exact verification meta and still no GoatCounter script.

## Gate, finish and deploy evidence

- Gate tier: **full** (`docs/site/.vitepress/config.mts` is not in the documentation tier). Final gate on `62f62c4`: `build:debug` 27.5s, `lint:all` 23.1s, `test` 75.2s, `test:playwright:smoke` 113.8s, `test:e2e:smoke` 152.1s — all passed, HEAD stamped. (An earlier run failed `lint:acceptance` because `FlowHome.vue` changed the spec 224 production-surface hash; `npm run acceptance:verify -- specs/224-docs-hero-alive-lines/acceptance/docs-hero-alive-lines.md` refreshed the evidence with screenshots unchanged, then the gate passed.)
- Finish: `npm run feature:finish -- --spec specs/225-docs-seo-analytics` merged `docs-seo-analytics` into `develop` (fast-forward), recorded `specs/225-docs-seo-analytics/cost.md`, and pushed `develop`. `develop` was 0 ahead / 0 behind `origin/develop` at `0d6af08` (merge plus cost commit).
- Docs deploy: `gh workflow run release-docs.yml --ref develop` → run `51990946052` (`https://github.com/kamransethi/Flow/actions/runs/51990946052`), conclusion `success`, head `0d6af088b577153e1b4ef13990153daa4c2a5db7`, 1m11s; `gh-pages` updated to `e02cc15` and GitHub Pages build reached `built`.

## Live verification (post-deploy)

| Check | Result |
| --- | --- |
| `https://kamransethi.github.io/Flow/sitemap.xml` | 200; 16 `<loc>` URLs, each contains `/Flow/` once, extensionless, canonical-aligned |
| `https://kamransethi.github.io/Flow/` | 200; contains exact `<meta name="google-site-verification" content="5rgalADCgoumRJycCzCCaBg8PsuD6pjJSmER9DIwo_4">`; no GoatCounter script; no `raw.githubusercontent.com`; per-page OG/Twitter title/description, on-site `og-image.png` (1200x630), canonical `https://kamransethi.github.io/Flow/`, `SoftwareApplication` JSON-LD |
| `https://kamransethi.github.io/Flow/og-image.png` | 200 |
| `https://kamransethi.github.io/Flow/docs/writing/writing` | 200; title `Markdown Editor for VS Code: Writing Guide \| Flow`; canonical `https://kamransethi.github.io/Flow/docs/writing/writing`; exact GSC meta present |
| `https://kamransethi.github.io/Flow/docs/writing/writing.html` | 200 (extensionless and `.html` both served) |
| `https://kamransethi.github.io/Flow/docs/reference/website-privacy` | 200 (unlinked draft) |

GoatCounter remains off: `GOATCOUNTER_CODE` is empty, no account/password was created, and no GoatCounter script is emitted. Search Console verification meta is live; owner still needs to click Verify in Search Console.

## GoatCounter activation follow-up (2026-12-26)

Owner brief: Kamran completed GoatCounter signup (site code `flowdocs`, dashboard `flowdocs.goatcounter.com`, timezone America/Toronto); email verification link was sent to the owner and awaits his click. No email links clicked, no credentials/secrets handled and `CREDENTIALS.env` never read.

Fact-check before edits: `docs/site/.vitepress/config.mts` had `GOATCOUNTER_CODE = ''`; its production-only head injection already emitted the standard async embed when non-empty (`async`, `src="https://gc.zgo.at/count.js"`, `data-goatcounter="https://${code}.goatcounter.com/count"`). Install links in `FlowHome.vue` already carried `data-goatcounter-event` and `theme/index.ts` already had the guarded click helper. `docs/site/07.reference/03.website-privacy.md` existed with conditional draft wording and was unlinked. The VitePress sitemap already emitted 16 URLs including `/Flow/docs/reference/website-privacy`, so linking the page does not change the URL count.

Changes:
- `docs/site/.vitepress/config.mts`: `GOATCOUNTER_CODE = 'flowdocs'`; added `Website privacy` to the Reference sidebar group and a VitePress footer message link to `/Flow/docs/reference/website-privacy`.
- `docs/site/.vitepress/theme/FlowHome.vue`: added the homepage footer nav link to `/Flow/docs/reference/website-privacy`; install links and `data-goatcounter-event` attributes unchanged.
- `docs/site/07.reference/03.website-privacy.md`: updated title/description/body for live analytics — GoatCounter cookieless aggregate page views and install-link clicks (Marketplace, Open VSX, GitHub, `.vsix`), no cookies/personal data/sale/ads, GitHub Pages hosting, opt-out by blocking.
- `specs/225-docs-seo-analytics/{spec,plan,tasks,verification}.md`: amended follow-up requirements/criteria, tasks and evidence.

Pre-gate checks:
- `npm run docs:build`: pass.
- Built-site assertions: pass — 16 built pages each contain exactly one exact GSC meta (`5rgalADCgoumRJycCzCCaBg8PsuD6pjJSmER9DIwo_4`) and exactly one `<script async data-goatcounter="https://flowdocs.goatcounter.com/count" src="https://gc.zgo.at/count.js"></script>`; no other third-party tracking; homepage install events (`install-marketplace`, `install-openvsx`, `install-github`, `install-vsix`) present; privacy link present on homepage and docs sample; privacy wording live with no conditional draft phrase; sitemap still 16 valid URLs including `/Flow/docs/reference/website-privacy`; no `robots.txt`.
- `npm run acceptance:verify -- specs/224-docs-hero-alive-lines/acceptance/docs-hero-alive-lines.md`: pass; refreshed spec 224 evidence for the `FlowHome.vue` footer link (screenshots unchanged, hero lines/reduced-motion unchanged).

Gate, finish and deploy evidence (follow-up):
- Gate tier: **full** (`docs/site/.vitepress/config.mts` is not in the documentation tier). Gate on `ffc342b`: queue wait 0.0s; `build:debug` 27.4s, `lint:all` 23.3s, `test` 89.4s, `test:playwright:smoke` 116.7s, `test:e2e:smoke` 153.4s — all passed, HEAD stamped.
- Finish: `npm run feature:finish -- --spec specs/225-docs-seo-analytics` acquired the queue after 0.0s, reused the gate stamp, merged `docs-goatcounter-live` into `develop` (fast-forward to `ffc342b`), appended the `docs-goatcounter-live` cost row to `specs/225-docs-seo-analytics/cost.md` (`0e529f8`), and pushed `develop`; `develop` was 0 ahead / 0 behind `origin/develop` at `0e529f8`. The worktree stayed registered in use for later `session:start` cleanup; local commits/worktrees preserved.
- Docs deploy: `gh workflow run release-docs.yml --ref develop` → run `52004385514` (`https://github.com/kamransethi/Flow/actions/runs/52004385514`), conclusion `success`, head `0e529f89c6afb88e8008fe4bf2e2c73d4e77d20a`, job 1m22s; `gh-pages` updated to `38296a5110c322de1f0fe41e2d59136015d68cdb` and GitHub Pages build reached `built`.

Live verification (follow-up post-deploy):

| Check | Result |
| --- | --- |
| `https://kamransethi.github.io/Flow/` | 200; exactly one `<script async data-goatcounter="https://flowdocs.goatcounter.com/count" src="https://gc.zgo.at/count.js"></script>`; exact GSC meta unchanged; install events `install-marketplace`/`install-openvsx`/`install-github`/`install-vsix` present; footer links to website privacy |
| `https://kamransethi.github.io/Flow/docs/writing/writing` | 200; exactly one GoatCounter count script and one `/Flow/docs/reference/website-privacy` link present; exact GSC meta present |
| `https://kamransethi.github.io/Flow/docs/reference/website-privacy` | 200; live cookieless GoatCounter + install-click privacy wording; count script present; linked |
| `https://kamransethi.github.io/Flow/sitemap.xml` | 200; 16 `<loc>` URLs, still includes `/Flow/docs/reference/website-privacy` |

Residuals: GoatCounter email verification link still awaits Kamran's click; GoatCounter API token remains owner-side (not created or handled here); Search Console Verify click still owner-side. No credentials/secrets handled, `CREDENTIALS.env` never read, no extension publish or release performed.
