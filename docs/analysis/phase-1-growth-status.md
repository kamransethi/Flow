# Flow growth — Phase 1 status

Date: 2026-12-26 (America/Toronto)
Status: Phase 1 complete for the safe scope. Icon C (2026-12-26), final
display name **Flow Studio - Visual Markdown, Diagrams and Knowledge
Management** (2026-12-26; supersedes the earlier same-day wording) and the
CLI/MCP decision (2026-12-26: ship in the next release, then the
listing fix) were chosen and recorded; Icon C production assets are stored in
`specs/227-tier1-listing-fix/assets/`. No public posting, publishing, deploy,
packaged icon replacement, rename or social-preview upload was performed.
Release steps and blockers live in one checklist:
`specs/229-cli-mcp-release-readiness/release-checklist.md`.
Source record: [seo-analytics-and-growth.md](seo-analytics-and-growth.md).

**Spec 230 (2026-12-26) — website prominence + CLI docs:** README now puts
the website CTA first under the lede with Install Marketplace/Open VSX beside
it and repeats website CTAs after the hero, in the CLI section, FAQ/support
and Documentation footer. A dedicated CLI guide page (`/docs/ai/cli`) replaces
the combined page's CLI section for search and documents spec 229 behavior.
Funnel design, attribution decision (`?ref=readme` on README CTA links only;
GoatCounter `ref` campaign source + canonical path; no `?ref=marketplace`
because all registries share root README) and live-vs-after-publish status are
recorded under "Spec 230" in the source record.

| Surface | Now (after spec 230 merge/push + docs deploy) | After next extension publish |
| --- | --- | --- |
| GitHub README | New CTA row/links and CLI guide link visible | Unchanged |
| Docs site | `/docs/ai/cli`, sitemap 17 URLs, homepage/AI links live | Unchanged |
| Marketplace / Open VSX README | Still shows the 2026.12.2401 README | New README appears after publish |
| `package.json` homepage | Already website; unchanged | Unchanged |

## 1. GitHub repo metadata audit and live changes

Applied live on `kamransethi/Flow` (reversible repo metadata only):

| Field | Before (2026-12-26) | After (2026-12-26) |
| --- | --- | --- |
| About description | `Flow: visual Markdown editor for VS Code with diagrams, Office/PDF viewers, spreadsheets, a local knowledge graph and AI agent tools.` | `Visual Markdown & knowledge workspace for VS Code — Office files, diagrams, graph, agents, plain Markdown in Git` |
| Homepage | `https://kamransethi.github.io/Flow/` | Unchanged (already the target URL) |
| Topics | `diagrams`, `knowledge-graph`, `local-first`, `markdown`, `markdown-editor`, `mcp`, `mermaid`, `vscode`, `vscode-extension`, `wysiwyg` (10) | Added `knowledge-base`, `wikilinks`, `excalidraw`, `git`, `documentation`, `note-taking`, `ai-agents`; retained existing `vscode` (17 total) |

Topic notes:

- `obsidian-alternative` was **omitted**. Flow is a VS Code-only extension,
  and the guide draft itself records Obsidian's wins on mobile apps, Canvas
  and the community plugin ecosystem. Labeling Flow an Obsidian alternative
  would overstate parity; the comparison guide can target that query
  honestly without claiming the topic.
- `excalidraw` is verified by the README and docs diagram formats.
- `wikilinks` is verified by `docs/site/02.writing/01.writing.md` and
  `README.md`.
- `mcp` was already present; `flow mcp` is `[Unreleased]` in `CHANGELOG.md`
  and Kamran decided on 2026-12-26 to ship it in the next release.

### Audit only — no change made

| Item | Observed 2026-12-26 | Proposed change (needs owner approval) |
| --- | --- | --- |
| Social preview | `usesCustomOpenGraphImage: false`; GitHub generates the preview from repo metadata/README | Draft ready at `specs/227-tier1-listing-fix/assets/github-social-preview-1280x640.png` (1280×640, Icon C + promise); awaiting Kamran approval, no upload. |
| Discussions | Enabled; categories Announcements, General, Ideas, Polls, Q&A, Show and tell; 2 discussions (#1 announcement, #2 feedback wanted) | After the demo video exists, open and pin one short "Show and tell" demo discussion with install links; keep Q&A/Ideas open and answer promptly. No category or post change in Phase 1. |
| Releases | Latest `v2026.12.2401` (`2026-12-25T02:02:22Z`), one release; release workflow always creates a GitHub Release with VSIX | Next release: user-facing highlights GIF, install links and upgrade notes in the release body (existing release flow). No release change in Phase 1. |
| Repo basics | Public, default branch `develop`, Issues enabled, Wiki disabled, AGPL-3.0, 0 stars, 0 forks, 0 open issues | No change. |

## 2. Draft / spec only (not implemented or published)

- **Tier 1 listing fix spec**: `specs/227-tier1-listing-fix/spec.md` (Draft,
  blocked on three remaining owner decisions; icon C, final display name and
  the CLI/MCP decision resolved 2026-12-26) with `plan.md`, `tasks.md` and
  `checklist.md`.
  Covers README install-first layout, 2-minute try, honest comparison,
  ≤30 keywords, specific categories, differentiator description,
  qna/pricing, gallery banner, provenance/hygiene follow-ups, clean-profile
  install smoke and a release/publish gate. No README, `package.json`,
  `package.nls.json` or icon edits were made in Phase 1.
- **Icon C production assets**: stored under
  `specs/227-tier1-listing-fix/assets/` (1024/512/256/128/64/32 PNGs,
  `preview-sheet.png`, `github-social-preview-1280x640.png` draft,
  `make_production.py`, `README.md`). Icon direction is resolved; packaged
  `icon.png` stays untouched until listing-fix implementation per
  `specs/227-tier1-listing-fix/plan.md` § Icon replacement patch plan.
- **SEO guide draft**: `docs/analysis/obsidian-alternative-in-vs-code-guide-draft.md`
  — internal preview only with title/meta/H1 proposal, honest Flow vs
  Obsidian comparison, internal-link and install-link plan, indexing steps
  after approval, and fact-check notes marking Obsidian claims to recheck at
  publish time. Not in `docs/site/`; no deploy; no public post.
- **Social preview asset**: draft at
  `specs/227-tier1-listing-fix/assets/github-social-preview-1280x640.png`
  (1280×640, Icon C + promise); awaiting Kamran approval, no upload.

## 3. Decisions before Tier 1 implementation/publish

Resolved 2026-12-26:

- **Icon direction**: Kamran chose **Icon C — Knowledge wave** on 2026-12-26.
  Legibility verdict (see
  `specs/227-tier1-listing-fix/assets/preview-sheet.png`): wave + 4 nodes read
  at actual 32px on dark and light listing backgrounds; white rings separate
  nodes from the wave; blue centres stay visible. Production assets are in
  `specs/227-tier1-listing-fix/assets/` (not yet packaged; `icon.png` not
  replaced). Exact replacement patch plan:
  `specs/227-tier1-listing-fix/plan.md` § Icon replacement patch plan.
- **CLI/MCP ship-or-strip**: Kamran decided on 2026-12-26 to ship `flow`
  auto-PATH and `flow mcp` in the next release, then do the listing fix.
  Publish is not approved: it waits for the release gate, the remaining
  listing decisions and Kamran's explicit approval. CLI quick wins and the
  release checklist live in `specs/229-cli-mcp-release-readiness/`.
- **Display name (final)**: Kamran chose, verbatim, **Flow Studio - Visual
  Markdown, Diagrams and Knowledge Management** (64 chars measured; the
  request noted 62; current `Flow Markdown Editor`, 20 chars). It supersedes
  the earlier same-day choice "Flow Studio - Markdown, Drawing and Knowledge
  Management" (56 chars) and accepts the Visual + Diagrams SEO tweak. Not
  renamed yet: `package.json`/`package.nls.json` displayName, README,
  listings and publish stay unchanged. Collision verdict (web search
  2026-12-26; not a trademark clearance): no exact match for the full string
  and no exact Marketplace/Open VSX/GitHub collision; bare "Flow Studio" is
  crowded/generic (`FlowStudio.flowstudio-mcp` on Marketplace and Open VSX,
  `Agent Flow Studio`, `GapFlow Flow Studio`, `DevFlow Studio`, `MoveFlow
  Studio`, GitHub `cofin/flow`, Autodesk/Microsoft/Crosser/MorphOS Flow
  Studio), so the subtitle does the differentiating work — do not shorten to
  bare "Flow Studio". SEO notes: 64 chars truncates sooner in narrow rows
  ("Flow Studio - Visual Markdown, Diag…"); keywords present: Visual,
  Markdown, Diagrams, Knowledge Management; still missing WYSIWYG, VS Code,
  editor (also workspace, Office, graph, wikilinks, Git/local-first,
  agents/MCP). Implementation keeps the full subtitle and compensates in
  description + ≤30 keywords at listing-fix time (`wysiwyg`, `visual markdown
  editor`, `diagrams`, `mermaid`, `excalidraw`, `drawio`, `knowledge base`,
  `wikilinks`, `knowledge graph`, `office`, `pdf`, `spreadsheet`, `git`,
  `local-first`, `ai agents`); description first line carries
  "visual/WYSIWYG Markdown editor for VS Code". Full record:
  `docs/analysis/seo-analytics-and-growth.md` § Display-name decision.

Awaiting Kamran:

1. **Entity / copyright / provenance owner**: `LICENSE.md` says
   `Copyright (C) 2026 Flux Software`, `package.json` author is
   `Flow contributors`, and the README fork credit to Markdown For Humans
   from concretios is unlinked with no entry in `THIRD_PARTY_LICENSES.md` or
   `LICENSE.md`. Needs an owner/legal decision on canonical name and wording.
2. **Comparison-table comfort**: approve an honest comparison table in the
   README (and the short table in the guide), or prose only.
3. **Listing fields**: approve specific categories (not Other-first),
   description wording, qna link and gallery banner colour/theme.

Outside spec 227, still awaiting Kamran:

- GoatCounter email verification click.
- GoatCounter API token via secure flow.
- SEO guide draft approval
  (`docs/analysis/obsidian-alternative-in-vs-code-guide-draft.md`).
- Social-preview draft approval
  (`specs/227-tier1-listing-fix/assets/github-social-preview-1280x640.png`);
  no upload.

## 4. Exact next steps

1. Kamran answers the three remaining decisions above and approves or edits
   the guide draft and social-preview draft.
2. Ship CLI/MCP in the next release through spec 229 and its release
   checklist (`specs/229-cli-mcp-release-readiness/release-checklist.md`),
   after the release gate and explicit publish approval.
3. Implement `specs/227-tier1-listing-fix` after decisions are recorded:
   README install-first layout, metadata edits using the final display name
   **Flow Studio - Visual Markdown, Diagrams and Knowledge Management**
   verbatim, provenance/licence wording, Icon C `icon.png` replacement per the patch
   plan, clean-profile install smoke, next release publish to Marketplace and
   Open VSX only with explicit approval.
4. On guide approval: run a docs-site spec to add the cleared page (frontmatter,
   internal/install links, sitemap grows 16 → 17), deploy docs after merge/push,
   live-verify, then request indexing in Google Search Console and confirm Bing
   picks it up; update `docs/analysis/seo-analytics-and-growth.md` and the
   weekly report.
5. After Kamran approves the 1280×640 Icon C social-preview draft
   (`specs/227-tier1-listing-fix/assets/github-social-preview-1280x640.png`),
   upload the GitHub social preview.
6. After the demo video exists, open and pin the demo discussion; add
   GoatCounter install-click tracking on the new guide when published.
7. Keep Phase 1 free of secrets: no passwords, API tokens or CREDENTIALS.env
   reads; the record holds only public embed values, account emails and site
   codes.
