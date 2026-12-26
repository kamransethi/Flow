# 2026-12-26 — Docs GoatCounter activation (spec 225 follow-up)

- Set `GOATCOUNTER_CODE = 'flowdocs'` in `docs/site/.vitepress/config.mts`; production builds emit the standard async GoatCounter embed (`https://flowdocs.goatcounter.com/count`, `https://gc.zgo.at/count.js`) once per page. GSC verification meta unchanged; no other tracking or added cookies.
- Linked `docs/site/07.reference/03.website-privacy.md` from the docs sidebar, VitePress footer and homepage footer; updated wording to live cookieless GoatCounter page-view and install-link click counting (16-URL sitemap unchanged, privacy still included).
- Built-site assertions passed on all 16 pages (single GSC meta + single count script, install `data-goatcounter-event` attributes retained, privacy links/wording live, sitemap 16 valid URLs). Spec 224 acceptance surface hash refreshed for the `FlowHome.vue` footer link.
- Details in `specs/225-docs-seo-analytics/verification.md`.
- Next: commit, run `npm run gate` (full tier), `npm run feature:finish -- --spec specs/225-docs-seo-analytics`, deploy docs via `release-docs` workflow_dispatch, live-verify GoatCounter script + sitemap 200, then record final evidence and mark spec Implemented.
