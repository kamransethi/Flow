# Feature Specification: remove-tracker-wiki-names

**Spec**: `220-remove-tracker-wiki-names`
**Mockup**: `(manual)`
**Created**: 2026-12-25
**Status**: Implemented (2026-12-25)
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

- **Goal**: Remove the two former external tracker/wiki product names from repository source, tests and fixtures.
- **Scope**: Test fixtures, test descriptions, comments, sample links and the stress-test Markdown/DOCX fixture in `src/__tests__/`.
- **Assumptions / exclusions**: The bundled third-party embedding model vocabulary keeps its upstream token and checksum so model downloads stay verifiable. Git history is not rewritten.
- **Confirmed paraphrase**: The owner asked for the tracker and wiki product names to be removed everywhere in the repository.

## Approaches considered

- **Option 1**: Replace each occurrence with neutral sample names and remove the legacy-tool regression block now covered by the exact expected-tool test.
- **Chosen**: Option 1; no production behavior changes.

## Problem

Repository tests and fixtures still used two external product names as sample skills, frontmatter keys, filter fences and issue links, even though those integrations were removed from the product surface.

## User scenarios

- As a maintainer, I want repository samples and tests to use neutral names so no external product branding remains in the codebase.

## Requirements

- **FR-001**: Replace tracked-source occurrences of both product names with neutral sample names without changing test intent or production behavior.

## Clarifications

- None.

## Acceptance criteria

- **AC-001** (FR-001): A case-insensitive repository search finds neither product name outside the pinned third-party model asset and untracked/local caches; the focused tests and `npm run gate` pass.

## Out of scope

- Rewriting git history or modifying the downloaded/shipped embedding model vocabulary/checksum.
- Changing product behavior, dependencies or message contracts.

## Testing

- Layer: Jest unit/component tests and Playwright specs (`harness/docs/TESTING.md § Which layer verifies your change?`).
- Proof: focused Jest suites for skills, frontmatter, spellcheck and indexer tests; `npm run gate`.
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `src/__tests__/**` | Neutral sample names in tests, fixtures and comments |
