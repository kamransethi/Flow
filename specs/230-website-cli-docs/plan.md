# Implementation Plan: website-cli-docs

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-26

## Approach

- README: insert one marketplace-safe bold-link CTA row right after the lede (Website with `?ref=readme` first, Install links beside it, then GitHub) and one truthful line selling the website; replace the single docs line after the hero with a mid-page website CTA; add the CLI guide link + next-release note in the CLI section; add an FAQ/support CTA and strengthen the footer Documentation CTA. Keep badges, hero and the detailed Install section.
- CLI docs: add a dedicated `/docs/ai/cli` page (source `docs/site/04.ai/03.cli.md`, rewrite to the `/docs/ai/cli` route) covering spec 229 behavior audited against the built CLI; trim the combined agent-tools page to the 19 LM tools + a short CLI/MCP pointer; add sidebar/rewrite/homepage links and update inbound links from AI/knowledge/reference pages.
- Record the funnel, `?ref=readme` attribution evidence (GoatCounter `ref` = campaign referrer; canonical strips query from path) and now-vs-after-publish state in the analysis docs; add CHANGELOG entries.
- Verify with a source-level Jest test, `npm run docs:build` + a built-HTML assertion script, URL link check, Playwright README preview screenshots, then the harness gate/finish/deploy/live check.

## Architecture and contracts

- No extension/runtime code changes; docs, README, config and test assertions only.
- Docs site routing contract: source `04.ai/03.cli.md` → rewrite to the `/docs/ai/cli` route → VitePress clean URL `/Flow/docs/ai/cli`; canonical/OG from page frontmatter via existing `transformHead`; sitemap auto-includes the page; GoatCounter injected once by `config.mts`.
- Attribution contract: README website CTA links carry `?ref=readme`; all other links remain clean; site canonical tags contain no query string.
- Next-release wording contract: "next release after 2026.12.2401" remains true after publish; 2026.12.2401 users get the direct bundled CLI path.

## Files and layers

- `README.md` — documentation source rendered by GitHub/Marketplace/Open VSX.
- `docs/site/04.ai/{03.cli.md,02.agent-tools-and-cli.md,01.ai.md}`, `docs/site/.vitepress/config.mts`, `docs/site/.vitepress/theme/DocsHome.vue`, `docs/site/05.knowledge/01.knowledge-and-views.md`, `docs/site/07.reference/01.settings-and-privacy.md` — VitePress site (FlowHome hero untouched to keep spec 224 acceptance hashes current).
- `docs/analysis/{seo-analytics-and-growth,phase-1-growth-status}.md`, `CHANGELOG.md` — records.
- `src/__tests__/cli/quickWins.test.ts` — source/config assertions (Jest).
- `specs/230-website-cli-docs/{verification.md,preview-*.png}` — evidence.
- `harness/state/handoffs/`, `harness/state/feedback/` — session records.

## Risks and out of scope

- `?ref=readme` can't distinguish Marketplace from GitHub because all registries render the same root README; documented honestly in the analysis record. `?ref=marketplace` deferred until a separate listing README exists.
- README/package changes land on GitHub after push but Marketplace/Open VSX keep the old README until the next extension publish; verification records both states.
- No extension publish, icon/name/keyword/category/qna/provenance/comparison edits, no CLI code changes, no secrets or `CREDENTIALS.env` reads. Existing commits/worktrees preserved.
