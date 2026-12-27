# Verification: website prominence + CLI docs (spec 230)

Date: 2026-12-26. No extension publish, tag or public post; `CREDENTIALS.env`
was never read. Decisions locked by Kamran: Icon C, display name "Flow Studio
- Visual Markdown, Diagrams and Knowledge Management", ship CLI/MCP next
release then listing fix. `package.json` listing fields/qna remain pending
spec 227; `package.json` itself was not modified (`homepage` verified as
`https://kamransethi.github.io/Flow/`).

## Design rationale

**Funnel before implementation:**

| Surface | Visitor intent | Primary action | Website role |
| --- | --- | --- | --- |
| Marketplace / Open VSX | Install or evaluate | Registry Install button; README install links stay first-class immediately beside the website | Demo, guides, CLI reference and trust destination |
| GitHub repo | Understand the project and install | Website + Install both primary in the README CTA row | Demo, guides, CLI reference and downloads |
| Docs site | Already evaluating or learning | SSR install links + GoatCounter install-click events | Destination; dedicated CLI guide added for search |

- README: one marketplace-safe bold-link row under the lede (no HTML buttons):
  **🌐 Website & live docs** · **Install: VS Code Marketplace** · **Install:
  Open VSX** · **GitHub**, followed by one truthful line. Repeat website CTAs
  after the hero, in the CLI section, in the FAQ and in the Documentation
  footer. The detailed Install section stays intact; the top CTA covers
  above-fold install. No badges/hero layout changes.
- Attribution decision: `?ref=readme` on README website CTA links only
  (primary row, post-hero CTA, CLI guide link, FAQ link, Documentation
  footer). `?ref=marketplace` is not emitted because Marketplace/Open VSX
  render the same root `README.md` as GitHub, so one `ref=readme` labels all
  README-driven clicks; per-registry attribution would need a separate
  listing README. Evidence (checked 2026-12-26): GoatCounter `hit.go` reads
  `ref` as a campaign referrer source (`RefSchemeCampaign`); `count.js` sends
  `q: location.search` and takes the page path from `<link rel="canonical">`
  when same-host; VitePress emits a query-free canonical URL via
  `transformHead`, so GoatCounter paths stay clean while `ref` is attributed.
  Sources: <https://goatcounter.com/help/js>,
  <https://goatcounter.com/help/campaigns>, <https://goatcounter.com/help/path>,
  `arp242/goatcounter` `hit.go` + `https://gc.zgo.at/count.js`.
- CLI docs split: dedicated `/docs/ai/cli` page (source
  `docs/site/04.ai/03.cli.md`, rewritten to the `/docs/ai/cli` route) targets "Flow CLI" /
  "Markdown CLI VS Code" search and gives README a direct CLI reference link.
  The existing `/docs/ai/agent-tools-and-cli` URL stays live for the 19
  `flow_*` LM tools and links to the CLI guide; sidebar, docs home, website
  home, AI page and knowledge/settings pages link to it. Wording uses "the
  next release after 2026.12.2401" so it stays accurate after publish, and
  tells 2026.12.2401 users to run `node <extension-folder>/dist/cli/flow.cjs`.

## Files

| File | Change |
| --- | --- |
| `README.md` | Primary CTA row under lede, repeat CTAs, CLI guide link, next-release truthfulness note |
| `docs/site/04.ai/03.cli.md` | New dedicated CLI guide (commands, flags, exit codes, MCP 23 tools, troubleshooting, availability) |
| `docs/site/04.ai/02.agent-tools-and-cli.md` | 19 LM tools + CLI/MCP pointer |
| `docs/site/04.ai/01.ai.md`, `docs/site/05.knowledge/01.knowledge-and-views.md`, `docs/site/07.reference/01.settings-and-privacy.md` | Internal links to the CLI guide |
| `docs/site/.vitepress/config.mts` | Rewrite `04.ai/03.cli.md` to the `/docs/ai/cli` route; sidebar "CLI & MCP" entry; top-nav CLI link |
| `docs/site/.vitepress/theme/DocsHome.vue` | Docs home hero "Flow CLI guide" button (FlowHome hero untouched for spec 224 acceptance hashes) |
| `docs/analysis/seo-analytics-and-growth.md`, `docs/analysis/phase-1-growth-status.md` | Funnel, attribution decision + evidence, live-vs-after-publish table |
| `CHANGELOG.md` | `[Unreleased]` entries for README prominence/attribution and CLI guide |
| `src/__tests__/cli/quickWins.test.ts` | Source/config assertions for README CTAs, CLI page metadata/content, docs wiring, homepage, no qna |
| `specs/230-website-cli-docs/{spec,plan,tasks,checklist,verification}.md`, `preview-*.png` | Spec and evidence |

## Commits

- Feature branch commit `5d6b490` (`docs(site): put website front and center
  and add CLI guide`), fast-forward merged into `develop`.
- Finish cost commit `ca02c92` (`chore(state): record the cost of
  website-cli-docs`), pushed to `origin/develop`.
- Docs deploy workflow run `52043481166` on `ca02c92` → `gh-pages` commit
  `29c23b5`.
- `package.json` unchanged: `homepage` already `https://kamransethi.github.io/Flow/`;
  pending spec 227 listing fields (`qna`, categories, description, keywords,
  icon, displayName) intentionally deferred.

## Gate evidence

- Focused Jest: `npm test -- src/__tests__/cli/quickWins.test.ts` — 8 passed.
- Docs build: `npm run docs:build` — build complete (4.04s), VitePress 1.6.4.
- Built-HTML assertions: assertion script run in the worktree scratch folder
  after `docs:build` — ALL PASS:
  - CLI page title `Flow CLI: Headless Markdown CLI for VS Code | Flow`,
    meta description 146 chars, canonical
    `https://kamransethi.github.io/Flow/docs/ai/cli` (no query), matching
    `og:title`/`og:description`/`og:url`.
  - `sitemap.xml` contains the CLI URL and 17 URLs total.
  - Exactly one GoatCounter config tag and one `count.js` per sampled page
    (homepage, docs home, CLI page, agent-tools page, AI page); canonical
    tags are query-free on all.
  - Homepage keeps 5 `data-goatcounter-event` install links; homepage, docs
    home and agent-tools page link `/Flow/docs/ai/cli`.
- Link check before deploy: all changed/used existing URLs returned HTTP 200
  (website root and `?ref=readme`, feature tour `?ref=readme`,
  agent-tools page, Marketplace, Open VSX, GitHub repo/discussions/issues/
  releases, sitemap). New `/Flow/docs/ai/cli` is verified live after deploy.
- CLI audit: built `dist/cli/flow.cjs` (`flow 2026.12.2401 (build 367b323)`)
  exercised in a temp vault for help, `--version`/`-V` + `--json`, index
  fresh/JSON, overview, doc (found/missing), comments, issues, suggest, all
  write commands with `--dry-run`, unknown command/flag did-you-mean, JSON
  errors on stderr, MCP `initialize`/`tools/list` (23 tools) and `flow mcp
  --help`.
- `npm run gate`: recorded after the feature commit (see final evidence).
- Preview screenshots (Playwright + Chrome, 900px desktop / 390px mobile
  marketplace-style render):
  - `specs/230-website-cli-docs/preview-readme-desktop.png` — CTA row above
    fold (`ctaTop` 207px < 1100px viewport), no horizontal overflow.
  - `specs/230-website-cli-docs/preview-readme-mobile.png` — CTA row wraps
    cleanly above fold (`ctaTop` 334px < 844px viewport), no horizontal
    overflow.
  - `specs/230-website-cli-docs/preview-readme-desktop-install.png` — Install
    section intact.

## Now vs after next publish

| Surface | Now (after `develop` merge/push + docs deploy) | After next extension publish |
| --- | --- | --- |
| GitHub `README.md` | New CTA row, repeat CTAs, CLI guide link and next-release note visible immediately | Same file |
| Docs site | `/docs/ai/cli` page, sitemap 17 URLs, homepage/docs-home links and `?ref=readme`-aware canonical tags live after `release-docs` deploy | Unchanged |
| Marketplace / Open VSX README | Still the 2026.12.2401 listing README | New README/CTAs appear when the next VSIX is published (no publish in this task) |
| `package.json` homepage | Already website; unchanged | Unchanged |

## Final evidence (2026-12-26)

- **Gate:** `npm run gate` green on `5d6b490` — `build:debug` 27.5s,
  `lint:all` 22.8s, `test` 90.2s, `test:playwright:smoke` 116.5s,
  `test:e2e:smoke` 153.2s; HEAD stamped, queue acquired 0.0s. Finish reused
  the stamp, held the finish queue alone (0.0s wait), fast-forward merged into
  `develop`, recorded the cost row in `specs/230-website-cli-docs/cost.md`,
  and pushed `develop` to `origin` (0/0).
- **Docs deploy:** `gh workflow run release-docs.yml --ref develop` → run
  `52043481166` concluded `success` on `ca02c92`; Pages build for `gh-pages`
  `29c23b5` reached status `built`.
- **Live verification (HTTP 200 + content assertions ALL LIVE PASS):**
  - `https://kamransethi.github.io/Flow/` — top-nav CLI link, 5
    `data-goatcounter-event` install links.
  - `https://kamransethi.github.io/Flow/docs/ai/cli` — title
    `Flow CLI: Headless Markdown CLI for VS Code | Flow`, meta description 146
    chars, canonical and `og:url`
    `https://kamransethi.github.io/Flow/docs/ai/cli`, one GoatCounter script,
    spec 229 content (23 tools, `flow --version`, troubleshooting).
  - `.../docs/ai/cli?ref=readme` — canonical still strip query; page 200.
  - `https://kamransethi.github.io/Flow/docs/` and `.../docs/ai/agent-tools-and-cli`
    — 200, link CLI guide.
  - `https://kamransethi.github.io/Flow/sitemap.xml` — 17 URLs including
    `https://kamransethi.github.io/Flow/docs/ai/cli`.
  - GitHub raw README on `develop` (`https://raw.githubusercontent.com/kamransethi/Flow/develop/README.md`)
    — 200, contains `?ref=readme` CTA and CLI guide link (README is live on
    GitHub immediately after push).
- **Not published:** Marketplace and Open VSX still render the 2026.12.2401
  listing README until the next extension publish; no extension publish, tag,
  GitHub Release or public post happened; `CREDENTIALS.env` was never read.
  FlowHome hero was left untouched so spec 224 acceptance hashes stay current.
