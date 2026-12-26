# Feature Specification: docs-seo-analytics

**Mockup**: `(manual)`
**Spec**: `225-docs-seo-analytics`
**Created**: 2026-12-26
**Status**: Implemented (2026-12-26)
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

- **Goal**: Give the Flow VitePress docs site a truthful technical SEO foundation and analytics-ready hooks for the owner-approved free stack (Google Search Console + GoatCounter), without creating accounts, inventing tokens or emitting placeholder tracking.
- **Scope**: `docs/site/` VitePress config, theme install links/click helper, page frontmatter/titles/H1s/internal links, one website privacy page, a 1200x630 on-site OG image, and the spec/verification evidence. Docs deploy uses the existing `release-docs` workflow_dispatch after merge/push.
- **Assumptions / exclusions**: No new landing/comparison/tutorial pages, marketplace metadata, icon, custom domain, account creation, extension publish/release, or `/Flow/robots.txt`. No secrets or `CREDENTIALS.env` reads. Word/PowerPoint stay read-only; CLI/MCP described only as shipped.
- **Confirmed paraphrase**: Owner Kamran approved the free stack on 2026-12-26 and asked for technical SEO fixes plus analytics-ready hooks that emit nothing until real GSC/GoatCounter values are set; validate the built site, gate, finish through the queue, push develop, deploy docs via workflow_dispatch and record live evidence.
- **Follow-up (2026-12-26)**: GoatCounter signup completed by Kamran (site code `flowdocs`, dashboard `flowdocs.goatcounter.com`, timezone America/Toronto). Enable the production embed for `flowdocs`, link the website privacy page and make its wording describe live cookieless counting plus install-click events, verify built HTML/sitemap, gate/finish/merge/push, deploy via `release-docs` workflow_dispatch and live-verify. Email verification and the GoatCounter API token remain owner-side; no credentials or email links touched.

## Approaches considered

- **Option 1**: Hand-maintained sitemap and meta tags in a separate template. Rejected: duplicates VitePress routing and drifts from pages.
- **Option 2**: VitePress native `sitemap`, `cleanUrls`, `transformHead` and frontmatter, with one config constant pair for analytics. Chosen: smallest complete change, URLs stay derived from the page list, and empty constants guarantee no emitted tags.
- **Option 3**: Add a `/Flow/robots.txt`. Rejected: crawlers read the host root only, so it would claim an effect it cannot have.

## Problem

The docs site at `https://kamransethi.github.io/Flow/` has no sitemap (404), repeats one 265-character meta description on all pages, uses generic titles/H1s, points social images at a mutable `develop` raw URL, lacks structured data, hides install routes behind client-side tab state, and has no analytics privacy note or guarded install-click hooks.

## User scenarios

- A search engine crawler reads a page's unique title, description, canonical, OG/Twitter tags, JSON-LD and install links from the SSR HTML without running JavaScript.
- A visitor finds a page through a keyword-specific title/H1 and follows descriptive in-body links to related guides.
- The owner later sets a real GSC verification token or GoatCounter code in one config file; only then do the verification meta or analytics script appear in production builds.
- A visitor reads the website privacy draft and understands cookieless aggregate counting, hosting and opt-out before analytics is enabled.

## Requirements

- **FR-001**: Emit `sitemap.xml` from VitePress with hostname `https://kamransethi.github.io/Flow/`; every URL contains `/Flow/` exactly once, is extensionless/canonical-aligned and maps to a built page. Confirm the docs workflow already checks out full history for `lastUpdated`/`lastmod`.
- **FR-002**: Use per-page frontmatter descriptions for `<meta name="description">`, `og:description` and `twitter:description`; use per-page titles for `og:title` and `twitter:title`; keep the global default description at 160 characters or fewer.
- **FR-003**: Give every page a unique keyword title and H1 with truthful claims (Word/PowerPoint read-only; CLI/MCP as shipped; no unverified user/quality claims); keep sidebar labels short.
- **FR-004**: Emit an absolute canonical URL including `/Flow/` on every page; align internal links and sitemap with `cleanUrls: true` and verify `.html` behaviour on GitHub Pages.
- **FR-005**: Emit per-page OG/Twitter title, description and image metadata; serve a 1200x630 PNG/JPG OG image from the site itself with width, height, type and alt; avoid a mutable `develop` raw URL.
- **FR-006**: Emit truthful `SoftwareApplication` JSON-LD on the homepage (name, category, OS, free offer, download URL, licence) and `BreadcrumbList`/`TechArticle` JSON-LD on docs pages; no `FAQPage` without a visible FAQ and no invented ratings.
- **FR-007**: Render Marketplace, Open VSX and GitHub install routes as crawlable anchors in the homepage SSR HTML without tab/JS state; make the get-started Marketplace mention a link.
- **FR-008**: Add low-risk in-body cross-links with descriptive anchors; verify every content image has meaningful alt text and fix only real gaps.
- **FR-009**: Add `GOOGLE_SITE_VERIFICATION` and `GOATCOUNTER_CODE` config constants; emit verification meta or GoatCounter script only when non-empty and only in production builds. Owner supplied the exact Search Console URL-prefix verification value on 2026-12-26 (`5rgalADCgoumRJycCzCCaBg8PsuD6pjJSmER9DIwo_4`). Follow-up 2026-12-26: GoatCounter signup is confirmed with site code `flowdocs`; set `GOATCOUNTER_CODE = 'flowdocs'` so production builds emit GoatCounter's standard async embed (`async`, `src="https://gc.zgo.at/count.js"`, `data-goatcounter="https://flowdocs.goatcounter.com/count"`) exactly once per page, with no other tracking or added cookies. Add install-click data attributes and a guarded click helper that no-ops when `window.goatcounter` is absent; install links must retain `data-goatcounter-event`.
- **FR-010**: Add a short website privacy page naming GoatCounter cookieless aggregate page views and install-link click events, no cookies/personal data/sale/ads, GitHub Pages hosting and opt-out by blocking. Follow-up 2026-12-26: now that analytics is live, link the page from the docs sidebar, the VitePress footer and the homepage footer, keep its wording truthful as live analytics (no conditional "when enabled" draft wording), and keep it in the 16-URL sitemap.
- **FR-011**: Do not add `/Flow/robots.txt`; document the host-root limitation and the root user-site/custom-domain decision in verification.
- **FR-012**: Validate `docs:build`, built HTML (home + docs samples), sitemap mapping, hero lines/reduced-motion unchanged, no placeholder tracking; run the appropriate gate tier, finish through the lifecycle queue, merge/push develop, deploy docs via `release-docs` workflow_dispatch, live-verify sitemap/meta/analytics and record evidence in `verification.md`.

## Clarifications

- None; the owner brief fixes the stack, scope and exclusions.

## Acceptance criteria

- **AC-001** (FR-001): `docs:build` emits `sitemap.xml` with 16 URLs, each containing `/Flow/` once, extensionless, canonical-aligned and mapping to a built `.html` page; `release-docs.yml` has `fetch-depth: 0`.
- **AC-002** (FR-002): Built pages have unique meta descriptions ≤160 chars, matching `og:description`/`twitter:description`, and per-page `og:title`/`twitter:title`; global default ≤160 chars.
- **AC-003** (FR-003): Every built page has a unique keyword title and H1; sidebar labels stay short; copy contains no unverified claims and keeps Word/PowerPoint read-only and CLI/MCP as shipped.
- **AC-004** (FR-004): Every built page has an absolute canonical under `https://kamransethi.github.io/Flow/`; internal links are extensionless; live GitHub Pages serves both extensionless and `.html` paths with 200.
- **AC-005** (FR-005): Every built page has per-page OG/Twitter tags and `og:image`/`twitter:image` at `https://kamransethi.github.io/Flow/og-image.png` with type `image/png`, width 1200, height 630 and alt; no `raw.githubusercontent.com` URL remains.
- **AC-006** (FR-006): Homepage JSON-LD is a truthful `SoftwareApplication` with free offer, licence, download URL, OS and category and no rating; docs pages include `BreadcrumbList` and `TechArticle`; no `FAQPage`.
- **AC-007** (FR-007): Homepage SSR HTML contains anchors for Marketplace, Open VSX and GitHub install routes; get-started contains a Marketplace link.
- **AC-008** (FR-008): New in-body cross-links resolve in the build; every content image has non-empty alt text (decorative logo/favicon `alt=""` allowed).
- **AC-009** (FR-009): Built HTML contains the exact `google-site-verification` meta (`5rgalADCgoumRJycCzCCaBg8PsuD6pjJSmER9DIwo_4`) on every page and, with `GOATCOUNTER_CODE = 'flowdocs'`, exactly one GoatCounter standard async embed (`https://flowdocs.goatcounter.com/count`, `https://gc.zgo.at/count.js`) on the homepage and every docs page; install links carry `data-goatcounter-event`; the click helper guards `window.goatcounter`; head injection is gated to production builds (dev/preview emit neither).
- **AC-010** (FR-010): `docs/site/07.reference/03.website-privacy.md` builds at `/Flow/docs/reference/website-privacy`, describes live cookieless GoatCounter page-view and install-click counting with no cookies/personal data/sale/ads, is linked from the docs sidebar, VitePress footer and homepage footer, and remains in the 16-URL sitemap.
- **AC-011** (FR-011): No `robots.txt` exists in the built site; verification records the host-root limitation and root/custom-domain decision.
- **AC-012** (FR-012): Verification records build/HTML/sitemap checks, hero/reduced-motion unchanged, gate/finish results, deploy run and live sitemap/meta/analytics checks (homepage and a docs page contain `flowdocs.goatcounter.com/count`, sitemap 200, exact GSC meta unchanged).

## Out of scope

- New landing, comparison or tutorial content pages; marketplace metadata; icon; custom domain; account creation; extension publish/release; spending; secrets/`CREDENTIALS.env`; `/Flow/robots.txt`.

## Testing

- Layer: docs site build + scripted built-HTML/sitemap assertions + browser/live checks (`harness/docs/TESTING.md § Which layer verifies your change?`).
- Proof: `npm run docs:build`; an assert-based built-site check of all pages, sitemap, JSON-LD, SSR install links, alt text, exact GSC meta, single GoatCounter embed per page and privacy links/wording; `npm run gate`; live checks after `release-docs` workflow_dispatch; evidence in `specs/225-docs-seo-analytics/verification.md`.

## Files

| File | Role |
| --- | --- |
| `docs/site/.vitepress/config.mts` | Sitemap, cleanUrls, per-page meta/OG/Twitter/canonical, JSON-LD, analytics constants (`GOATCOUNTER_CODE = 'flowdocs'`) and production-only head injection, sidebar/footer privacy links, privacy rewrite |
| `docs/site/.vitepress/theme/index.ts` | Guarded install-click analytics helper |
| `docs/site/.vitepress/theme/FlowHome.vue` | SSR install route links, install-click data attributes and homepage footer privacy link |
| `docs/site/.vitepress/theme/DocsHome.vue` | Keyword docs-index H1 |
| `docs/site/**/*.md` | Per-page titles/descriptions/H1s, cross-links, Marketplace link, live website privacy page |
| `docs/site/public/og-image.png` | On-site 1200x630 OG image |
| `specs/225-docs-seo-analytics/*` | Spec, plan, tasks, checklist and verification evidence |
