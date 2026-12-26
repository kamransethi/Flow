# Flow growth — Phase 1 status

Date: 2026-12-26 (America/Toronto)
Status: Phase 1 complete for the safe scope. No public posting, publishing,
deploy, icon replacement or social-preview upload was performed.
Source record: [seo-analytics-and-growth.md](seo-analytics-and-growth.md).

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
- `mcp` was already present; note that `flow mcp` is still `[Unreleased]` in
  `CHANGELOG.md`.

### Audit only — no change made

| Item | Observed 2026-12-26 | Proposed change (needs owner approval) |
| --- | --- | --- |
| Social preview | `usesCustomOpenGraphImage: false`; GitHub generates the preview from repo metadata/README | Prepare a 1280×640 PNG from the approved `docs/site/public/og-image.png` (1200×630) artwork with name + one-line value; upload only after Kamran approves the preview. Not uploaded in Phase 1. |
| Discussions | Enabled; categories Announcements, General, Ideas, Polls, Q&A, Show and tell; 2 discussions (#1 announcement, #2 feedback wanted) | After the demo video exists, open and pin one short "Show and tell" demo discussion with install links; keep Q&A/Ideas open and answer promptly. No category or post change in Phase 1. |
| Releases | Latest `v2026.12.2401` (`2026-12-25T02:02:22Z`), one release; release workflow always creates a GitHub Release with VSIX | Next release: user-facing highlights GIF, install links and upgrade notes in the release body (existing release flow). No release change in Phase 1. |
| Repo basics | Public, default branch `develop`, Issues enabled, Wiki disabled, AGPL-3.0, 0 stars, 0 forks, 0 open issues | No change. |

## 2. Draft / spec only (not implemented or published)

- **Tier 1 listing fix spec**: `specs/227-tier1-listing-fix/spec.md` (Draft,
  blocked on owner decisions) with `plan.md`, `tasks.md` and `checklist.md`.
  Covers README install-first layout, 2-minute try, honest comparison,
  ≤30 keywords, specific categories, differentiator description,
  qna/pricing, gallery banner, provenance/hygiene follow-ups, clean-profile
  install smoke and a release/publish gate. No README, `package.json`,
  `package.nls.json` or icon edits were made in Phase 1.
- **SEO guide draft**: `docs/analysis/obsidian-alternative-in-vs-code-guide-draft.md`
  — internal preview only with title/meta/H1 proposal, honest Flow vs
  Obsidian comparison, internal-link and install-link plan, indexing steps
  after approval, and fact-check notes marking Obsidian claims to recheck at
  publish time. Not in `docs/site/`; no deploy; no public post.
- **Social preview asset**: proposal only (above). No upload.

## 3. Decisions awaiting Kamran before Tier 1 implementation/publish

1. **Display name**: keep `Flow Markdown Editor` or change to
   `Flow — WYSIWYG Markdown & Knowledge Workspace` (or another identity).
2. **Entity / copyright / provenance owner**: `LICENSE.md` says
   `Copyright (C) 2026 Flux Software`, `package.json` author is
   `Flow contributors`, and the README fork credit to Markdown For Humans
   from concretios is unlinked with no entry in `THIRD_PARTY_LICENSES.md` or
   `LICENSE.md`. Needs an owner/legal decision on canonical name and wording.
3. **Icon direction**: `icon.png` is 1024×915 and reads
   `FLUXMARK SOFTWARE`; previews are handled separately. Spec 227 does not
   replace the icon.
4. **CLI/MCP ship-or-strip**: `flow` auto-PATH and `flow mcp` are in
   `CHANGELOG.md` `[Unreleased]`, not in published v2026.12.2401. Ship them
   in the next release or strip the README claims and keep the new guide
   free of them.
5. **Comparison-table comfort**: approve an honest comparison table in the
   README (and the short table in the guide), or prose only.
6. **Listing fields**: approve specific categories (not Other-first),
   description wording, qna link and gallery banner colour/theme.

## 4. Exact next steps

1. Kamran answers the six decisions above and approves or edits the guide
   draft and social-preview plan.
2. Implement `specs/227-tier1-listing-fix` after decisions are recorded:
   README install-first layout, metadata edits, provenance/licence wording,
   clean-profile install smoke, next release publish to Marketplace and Open
   VSX only with explicit approval.
3. On guide approval: run a docs-site spec to add the cleared page (frontmatter,
   internal/install links, sitemap grows 16 → 17), deploy docs after merge/push,
   live-verify, then request indexing in Google Search Console and confirm Bing
   picks it up; update `docs/analysis/seo-analytics-and-growth.md` and the
   weekly report.
4. After owner approval of a prepared 1280×640 asset, upload the GitHub social
   preview.
5. After the demo video exists, open and pin the demo discussion; add
   GoatCounter install-click tracking on the new guide when published.
6. Keep Phase 1 free of secrets: no passwords, API tokens or CREDENTIALS.env
   reads; the record holds only public embed values, account emails and site
   codes.
