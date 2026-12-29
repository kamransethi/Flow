# Record: docs-growth-record

**Spec**: `226-docs-growth-record`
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

Kamran asked to store the SEO, analytics and free-growth draft in the docs
folder so the record is not lost. The draft is an internal living record for
the owner, not published documentation or agent guidance.

## Method

- Placed the record in the internal analysis home (ADR 0029: one home per
  record; the record was removed from the public tree on 2026-12-28). It was
  not scanned by `lint:docs` and not published by the VitePress docs site
  under `docs/site/`.
- Added one row to `docs/analysis/README.md` and widened its title and intro
  to cover both the harness analysis and this record; the verdict content is
  unchanged.
- Fact-checked the draft against specs 224/225 verification records, the
  production constants in `docs/site/.vitepress/config.mts`, package version,
  keywords, icon, command/editor/tool counts, and README claims.
- Reassembled the pasted draft verbatim: 23,736 bytes, 394 lines. No
  passwords, API tokens or secrets were added; the public Search Console meta
  value and GoatCounter site code are public embed values.

## Findings

- Draft matches the repo: version 2026.12.2401, 52 keywords, `icon.png`
  1024x915 reading "FLUXMARK SOFTWARE", 108 commands, 12 custom editors,
  19 language-model tools, 1 chat participant, `GOOGLE_SITE_VERIFICATION` and
  `GOATCOUNTER_CODE = 'flowdocs'` constants, 16-URL sitemap, 1200x630
  `og-image.png`, spec 224/225 verification hashes and results.
- README blockers match: unreleased CLI auto-PATH and `flow mcp` claims in
  `CHANGELOG.md`, unlinked fork credit with no Markdown For Humans entry in
  `THIRD_PARTY_LICENSES.md`/`LICENSE.md`, `graph.gif` 3.4 MB, `SECURITY.md`
  3.x version table, `@flow` vs chat-participant `name` mismatch, CLI refresh
  keyed only on the version marker and no `--version` flag.
- No factual corrections were required.
- No public docs site, README, package metadata or extension behaviour
  changed. No publish, post or deploy performed.

## Outcome

Recorded in the internal analysis home (removed from the public tree on
2026-12-28), indexed from `docs/analysis/README.md`, and validated with the
gate selected by `harness/config/validation.json` for the changed paths.

## Files

- Internal analysis record and index row (removed from the public tree on 2026-12-28)
- `docs/analysis/README.md`
- `specs/226-docs-growth-record/spec.md`
- `harness/state/handoffs/2026-12-26-docs-growth-record.md`
- `harness/state/feedback/2026-12-26-docs-growth-record.md`
