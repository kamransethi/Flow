# Feature Specification: website-cli-docs

**Spec**: `230-website-cli-docs`
**Mockup**: `(manual)`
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

- **Goal**: Make https://kamransethi.github.io/Flow/ front and center in the GitHub/Marketplace/Open VSX README without burying Install, update the documentation site's CLI guide to match the shipped spec 229 CLI/MCP behavior and next-release truthfulness, record the attribution and funnel decisions, and land the changes on `develop` for the next release.
- **Scope**: `README.md` CTA row and repeat CTAs; `package.json` homepage verification only; dedicated CLI guide page on the docs site plus refreshed agent-tools page, sidebar/rewrite/homepage links; `docs/site/.vitepress/theme` internal links; CHANGELOG `[Unreleased]` entries; `docs/analysis/phase-1-growth-status.md` funnel/attribution/live-vs-after-publish record (the supporting internal analysis record was removed from the public tree on 2026-12-28); README desktop/mobile previews; docs build and built-HTML assertions; gate/finish queue merge and push `develop`; docs deploy `workflow_dispatch` and live verification.
- **Assumptions / exclusions**: Decisions locked by Kamran: Icon C, display name "Flow Studio - Visual Markdown, Diagrams and Knowledge Management", ship CLI/MCP next release then listing fix, no extension publish/post in this task. Do not change `package.json`/`package.nls.json` display name, icon, keywords or categories; listing fields/qna remain pending spec 227 decisions. No provenance/comparison decisions. Never read `CREDENTIALS.env`; no secrets. Preserve existing local commits/worktrees. README/package changes are visible on GitHub after push; Marketplace/Open VSX only pick them up after the next publish (recorded in verification).
- **Confirmed paraphrase**: Kamran, 2026-12-26: the main website is not prominent in README/marketplaces and should be front and center without burying Install; CLI docs also need updating. Refine the funnel, then implement it through the Flow harness. The full brief is `flow-website-prominence-cli-docs-opencode-prompt.md`.

## Approaches considered

- **Chosen**: one spec (`230`) for the README/website funnel, CLI docs split and analysis/changelog record, landing directly on `develop` for the next release. The changes share one documentation surface and one reviewable funnel change.
- **Expand the combined agent-tools page only**: rejected because a dedicated page can target "Flow CLI" / "Markdown CLI VS Code" search intent, keeps the README CLI link direct, and lets the agent-tools page stay focused on VS Code LM tools; the existing agent-tools URL stays live and links to the new guide.
- **Use `?ref=readme` and `?ref=marketplace`**: `?ref=readme` is used on README website CTA links only; `?ref=marketplace` is not emitted because Marketplace and Open VSX render the same root `README.md` as GitHub, so a separate registry tag cannot be produced without a separate listing README. GoatCounter parses `ref` as a campaign referrer source and the site's canonical tag keeps GoatCounter's path clean.
- **Keep clean URLs only**: rejected because Marketplace/Open VSX link referrers can be stripped; `?ref=readme` gives explicit attribution while canonical tags preserve SEO and sharing.

## Problem

The website is a well-made demo/docs destination but is buried third in the README badge row and only mentioned once under the hero, while Install sits near the end. The CLI reference lives inside a combined agent-tools page, states CLI auto-PATH/MCP as if they were in released 2026.12.2401, omits several working commands/flags, exit/error semantics, MCP tool count and troubleshooting. `package.json` homepage is already the website; listing fields remain pending.

## User scenarios

- As a Marketplace/Open VSX visitor, I see a Website link first and Install links immediately beside it above the fold, without losing the registry Install button's priority.
- As a GitHub visitor, I find the website and install links together, then repeat website CTAs at the middle and end of the README.
- As a CLI user or agent, I find a dedicated CLI guide with accurate commands, flags, exit codes, MCP setup and troubleshooting for both the next release and 2026.12.2401.
- As the owner, GoatCounter can attribute README-driven website clicks while canonical URLs stay clean, and the README/analysis record says what is live now versus after the next release publish.

## Requirements

- **FR-001**: README has a primary marketplace-safe Markdown CTA row immediately under the lede, above badges/hero: **🌐 [Website & live docs](https://kamransethi.github.io/Flow/?ref=readme)** · **[Install: VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=kamransethi.gpt-ai-markdown-editor)** · **[Install: Open VSX](https://open-vsx.org/extension/kamransethi/gpt-ai-markdown-editor)** · **[GitHub](https://github.com/kamransethi/Flow)**, with one truthful short line selling the website click. Repeat website CTAs after the hero/feature overview, in the CLI section (link the CLI guide), in FAQ/support, and in the footer Documentation section. Keep the detailed Install section.
- **FR-002**: README CLI section links the dedicated CLI guide, mentions `--version`, PATH install and MCP truthfully, and notes next-release availability where a 2026.12.2401 user would otherwise be misled. All new/changed URLs return 200 and new images/badges have alt text.
- **FR-003**: Verify `package.json` homepage is `https://kamransethi.github.io/Flow/` and keep it; repository/bugs unchanged. Do not add `qna`, change display name/icon/keywords/categories; record pending listing fields in the spec.
- **FR-004**: Create a dedicated CLI guide page (`/docs/ai/cli`) with meta title/description ≤160 chars: availability and installation (auto-PATH, same-version sha256 refresh, `Flow: Install flow CLI`, Doctor PATH check, Node 20+ launcher/editor fallback, new terminal), `--version`/`-V` + `--json`, help forms, workspace resolution, returns/exit codes, JSON error shape, did-you-mean, all read and write commands with `--dry-run`/`--expected-mtime`/content flags, MCP (`flow mcp`, Connect agents, 23 tools, workspace/vaultPath), limits, and troubleshooting (stale pre-229 same-version CLI, PATH needs new terminal, `dist/**` indexing noise follow-up, missing-note exit 1, values starting with `--`). Wording must not claim 2026.12.2401 has the next-release features.
- **FR-005**: Update the combined agent-tools page and the AI page, docs sidebar, VitePress rewrites and homepage/docs home so the CLI guide is discoverable and existing internal links resolve; sitemap picks up the new CLI URL; GoatCounter script remains exactly once per page and install events remain intact.
- **FR-006**: Record funnel design, `?ref=readme` attribution decision and evidence, and now-vs-after-publish status in the growth analysis record (removed from the public tree on 2026-12-28) and `docs/analysis/phase-1-growth-status.md`; add CHANGELOG `[Unreleased]` entries for website prominence and CLI docs.
- **FR-007**: Add focused source-level assertions for README CTA/attribution order, CLI guide metadata/content, config/sidebar/rewrite wiring and docs parity; build the docs site and run built-HTML assertions for CLI page title/meta/canonical/OG, sitemap CLI URL, GoatCounter script once, install events intact, and canonical query stripping.
- **FR-008**: Generate and visually check README preview screenshots at desktop and mobile marketplace widths showing CTA above the fold and Install not buried; store them under the spec folder. Update docs analysis + changelog; write `specs/230-website-cli-docs/verification.md` with design rationale, files, commits, gate evidence, preview paths and now-vs-after-publish table.
- **FR-009**: Follow the Flow harness lifecycle: feature worktree, test-first where code/config assertions apply, `npm run gate` green, `npm run feature:finish` through the queue alone, merge/push `develop` 0/0, docs deploy via `release-docs.yml` `workflow_dispatch` when docs changed, live verify website + CLI page + sitemap; preserve local commits/worktrees; no publish/post; never read `CREDENTIALS.env`.

## Clarifications

- Page split choice: a dedicated CLI guide page is chosen because it targets "Flow CLI" search intent and gives README a direct CLI reference destination; `/docs/ai/agent-tools-and-cli` remains live for existing links and keeps the 19 `flow_*` LM tools plus MCP summary.
- Attribution: `?ref=readme` only on README website CTA links; `?ref=marketplace` cannot be separated because all registries render the same root README. GoatCounter `hit.go` treats `ref` as a campaign referrer source, sends `q: location.search`, and `count.js` uses the site canonical URL for the path; VitePress canonical excludes query strings.
- Next-release truthfulness wording uses "the next release after 2026.12.2401" so it stays accurate after publish.
- README/package changes become visible on GitHub immediately after push; Marketplace/Open VSX only after the next extension publish (no publish now).

## Acceptance criteria

- **AC-001** (FR-001): README source assertions show the CTA row is after the lede and before badges/hero, order Website → Install Marketplace → Install Open VSX → GitHub, `?ref=readme` on README website CTA links, repeat CTAs after hero/feature overview, CLI section, FAQ/support and Documentation footer, and the detailed Install section remains.
- **AC-002** (FR-002): README CLI section links the new CLI guide, mentions `--version`/PATH/MCP with next-release note; every new/changed URL returns HTTP 200; preview screenshots confirm CTA above fold on desktop and mobile and Install is not buried.
- **AC-003** (FR-003): `package.json` `homepage` remains `https://kamransethi.github.io/Flow/`; no displayName/icon/keyword/category/qna changes; pending items recorded in spec.
- **AC-004** (FR-004): Built `/docs/ai/cli` HTML has title, description ≤160, canonical, OG tags; page includes all audited commands/flags/exit/error/MCP/troubleshooting/availability wording and no false 2026.12.2401 claim.
- **AC-005** (FR-005): Docs build passes; sidebar and rewrites include `/docs/ai/cli`; AI page, docs home/homepage and agent-tools page link to it; sitemap includes the CLI URL; built HTML has one GoatCounter script and the install event attributes remain present.
- **AC-006** (FR-006): Analysis docs record funnel/attribution/now-vs-after-publish; CHANGELOG `[Unreleased]` has website prominence + CLI docs entries.
- **AC-007** (FR-007): Focused Jest assertions pass and built-HTML assertion script exits 0 with CLI title/meta/canonical/OG, sitemap URL, single GoatCounter script, install events and query-free canonical checks recorded in verification.md.
- **AC-008** (FR-008): Preview PNGs exist under the spec folder and are visually checked; `verification.md` has rationale, files, commits, gate evidence, preview paths and now-vs-after-publish table.
- **AC-009** (FR-009): Gate green and stamped; finish queue merges/pushes `develop` 0/0; docs deploy workflow_dispatch succeeds; live website, CLI page and sitemap verified; handoff/feedback fragments written; no publish/post; `CREDENTIALS.env` never read.

## Out of scope

- Extension publish, tags, GitHub Release, posts, social preview upload, icon/display-name/listing-field/provenance/comparison changes, package metadata edits beyond verification.
- CLI behavior/code changes (spec 229 implementation stays as-is), excluding build-folder indexing follow-up.
- Hero/copy redesign of the website beyond CLI guide discoverability links.

## Testing

- Layer: Jest source/config assertions (`src/__tests__/cli/quickWins.test.ts` or docs-site test) plus docs build and built-HTML assertions, README link check and Playwright preview screenshots (`harness/docs/TESTING.md` Which layer verifies your change?).
- Proof: focused Jest test for AC-001/AC-003/AC-004/AC-005/AC-006; `npm run docs:build` + built-HTML assertion script for AC-004/AC-005/AC-007; link check and preview screenshots for AC-002/AC-008; `npm run gate` for AC-009.
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `README.md` | Primary CTA row, repeat CTAs, CLI section truthfulness |
| `docs/site/04.ai/03.cli.md`, `docs/site/04.ai/02.agent-tools-and-cli.md`, `docs/site/04.ai/01.ai.md` | Dedicated CLI guide + agent tools/internal links |
| `docs/site/.vitepress/config.mts`, `docs/site/.vitepress/theme/DocsHome.vue` | Rewrite, sidebar, nav CLI link, docs home hero link |
| `docs/site/05.knowledge/01.knowledge-and-views.md`, `docs/site/07.reference/01.settings-and-privacy.md` | Internal CLI guide links |
| `docs/analysis/phase-1-growth-status.md`, `CHANGELOG.md` | Funnel/attribution record and changelog |
| `src/__tests__/cli/quickWins.test.ts` | Source/config assertions |
| `specs/230-website-cli-docs/*` | Spec, plan, tasks, checklist, verification, preview PNGs |
| `harness/state/handoffs/`, `harness/state/feedback/` | Session handoff and feedback |
