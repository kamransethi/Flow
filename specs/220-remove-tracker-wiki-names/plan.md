# Implementation Plan: remove-tracker-wiki-names

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-25

## Approach

- Rename sample skills, frontmatter keys, fence names and issue links to neutral names (`tracker`, `wiki`, `wiki_page_id`/`wiki_url`, `tracker-filter`, `DEMO-127`).
- Drop the legacy-tool absence block in `languageModelTools.test.ts`; the exact expected-tool list already pins the surface.
- Update the stress-test Markdown fixture and its bundled DOCX text to match.

## Architecture and contracts

- None; test fixtures and test-only names change, with no production code, message type or persistence changes.

## Files and layers

- `src/__tests__/**`: Jest and Playwright specs, fixtures and stress-test Markdown/DOCX assets.

## Risks and out of scope

- The third-party embedding tokenizer vocabulary keeps its upstream token and hash so `ensureModel` can still verify dev-copy and downloaded files.
