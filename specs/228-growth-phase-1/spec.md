# Record: growth-phase-1

**Spec**: `228-growth-phase-1`
**Mockup**: `(manual)`
**Created**: 2026-12-26
**Status**: Implemented (2026-12-26)
**Workflow**: record

## Sections

- Problem
- Method
- Findings
- Outcome
- Files

## Problem

Kamran approved Phase 1 of the free-growth playbook after the SEO/analytics
record landed: audit and apply low-risk reversible GitHub repo metadata,
prepare the Tier 1 listing-fix spec with owner decisions flagged, draft the
first SEO comparison guide for review, and record status without public
posting, publishing, icon replacement, social-preview upload, demo work or
secrets.

## Method

- Audited the live `kamransethi/Flow` repo metadata with the GitHub CLI:
  description, homepage, topics, social preview flag, Discussions and
  categories, issues/wiki, releases, default branch, licence and counts.
- Applied only the reversible Tier 2 metadata from the internal growth
  analysis record (removed from the public tree on 2026-12-28): About
  description and topics through the GitHub REST API with UTF-8 JSON
  payloads; homepage already matched the target. Verified the result by
  reading the repo back.
- Wrote `docs/analysis/phase-1-growth-status.md` with before/after values,
  audit-only items, draft/spec-only items, decisions awaiting Kamran and
  exact next steps; indexed it and the guide draft (removed from the public
  tree on 2026-12-28) in `docs/analysis/README.md`.
- Prepared the listing-fix spec documents (spec, checklist and verification
  later removed from the public tree; `specs/227-tier1-listing-fix/plan.md`
  and `tasks.md` retained); no README, `package.json`, `package.nls.json` or
  icon edits.
- Drafted an internal guide preview (removed from the public tree on
  2026-12-28) with title/meta/H1 proposal, honest comparison, internal-link
  and install-link plan, post-approval indexing steps and a fact-check
  section marking claims to recheck at publish time.
- Did not touch `docs/site/`, `README.md`, package metadata or extension
  behaviour; no deploy, publish, post, social-preview upload or icon
  replacement; `CREDENTIALS.env` was never read and no secrets were handled.

## Findings

- GitHub live before: description `Flow: visual Markdown editor for VS Code
  with diagrams, Office/PDF viewers, spreadsheets, a local knowledge graph
  and AI agent tools.`; homepage already
  `https://kamransethi.github.io/Flow/`; 10 topics; Discussions enabled with
  six categories and two discussions; latest release `v2026.12.2401`;
  custom Open Graph image false; default branch `develop`; AGPL-3.0.
- GitHub live after: description `Visual Markdown & knowledge workspace for
  VS Code — Office files, diagrams, graph, agents, plain Markdown in Git`;
  topics now 17 (added `knowledge-base`, `wikilinks`, `excalidraw`, `git`,
  `documentation`, `note-taking`, `ai-agents`; kept existing accurate
  `vscode`); homepage unchanged.
- `obsidian-alternative` was intentionally omitted: Flow is VS Code-only and
  the draft records Obsidian winning on mobile, Canvas and plugins, so the
  topic would overstate parity.
- Social preview, pinned demo discussion, release notes and docs-site guide
  publication remain proposals only, awaiting owner review/approval.

## Outcome

- Phase 1 status is stored at `docs/analysis/phase-1-growth-status.md` and
  indexed from `docs/analysis/README.md`; the draft guide and removed
  listing-fix records were deleted from the public tree on 2026-12-28, and
  the Tier 1 listing fix later shipped under `specs/227-tier1-listing-fix/`.
- Decisions awaiting Kamran: display name; entity/copyright/provenance owner;
  icon direction (separate previews); CLI/MCP ship-or-strip;
  comparison-table comfort; listing fields (categories, description, qna,
  gallery banner).
- Gate and finish evidence are recorded in the session report and the owning
  spec's cost row.

## Files

- `docs/analysis/phase-1-growth-status.md`
- `docs/analysis/README.md`
- `specs/227-tier1-listing-fix/plan.md`
- `specs/227-tier1-listing-fix/tasks.md`
- `specs/228-growth-phase-1/spec.md`
- `harness/state/handoffs/2026-12-26-growth-phase-1.md`
- `harness/state/feedback/2026-12-26-growth-phase-1.md`
