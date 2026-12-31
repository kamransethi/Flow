# Feature Specification: docs-launch-audit

**Spec**: `272-docs-launch-audit`
**Mockup**: `(manual)`
**Created**: 2026-12-31
**Status**: Implemented (2026-12-31)
**Workflow**: spec-kit
**Surfaces**: README.md, docs/site pages and screenshots
**Default state**: Docs describe shipped defaults: page view on, Share and skills marketplace off behind opt-in flags. No product behaviour changes.
**Visual evidence**: none (no UI, docs-only audit)
**Distinct from**: `specs/271-roadmap-semantic-verdict` by auditing user docs against features landed since v2026.12.2701 rather than one roadmap item.
**Owner decision**: launch held; Share and skills marketplace flags stay default-off and are only documented.
**Hand-test**: None needed for this docs-only change; the existing `flow.home.share.enabled` and `flow.skills.marketplace.enabled` flags are unchanged.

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

- **Goal**: close user-doc gaps for features landed since v2026.12.2701 and link the roadmap.
- **Scope**: settings reference hidden flags, feature tour README auto-open, Flow Home and Page view/review comment screenshots, README Flow Home row and ROADMAP link, releases ROADMAP link.
- **Assumptions / exclusions**: neutral examples only; launch held; nothing published.
- **Confirmed paraphrase**: audit and fix user docs on branch `docs-launch-audit`; finish through the serial token when ready.

## Approaches considered

- **Option 1**: patch the existing pages and reuse spec evidence screenshots. Chosen: smallest complete change, no new nav.
- **Option 2**: add new docs pages for each feature. Rejected: the existing pages already cover them.

## Problem

The docs site already covered Left Panel cockpit, page view and comments, but the hidden Share/skills flags were missing from the settings table, the feature tour did not say README opens automatically, four new features lacked screenshots, and the roadmap was not linked from README or releases.

## User scenarios

- As a reader, I can see the exact default-off flags for Share and the skills marketplace.
- As a new user, I see the Flow Home cockpit, page view and review comments illustrated.
- As a user who runs the feature tour, I know its README opens automatically.
- As a contributor, I can reach the roadmap from README and the docs releases page.

## Requirements

- **FR-001**: Settings reference lists `flow.home.share.enabled` and `flow.skills.marketplace.enabled` as default-false hidden flags.
- **FR-002**: Feature tour page states README opens in the Flow editor and shows the tour README screenshot.
- **FR-003**: Writing and knowledge pages show current Page view, review comments and Flow Home screenshots.
- **FR-004**: README and releases page link ROADMAP.md; README lists Flow Home with the opt-in flag defaults.

## Clarifications

- None.

## Acceptance criteria

- **AC-001** (Journey, FR-001): `npm run lint:docs` passes with the new settings rows.
- **AC-002** (FR-002): Feature tour page contains the README auto-open sentence and image path.
- **AC-003** (FR-003): VitePress `npm run docs:build` resolves all four new screenshots.
- **AC-004** (FR-004): README and releases page link `ROADMAP.md`.

## Out of scope

- Publishing, version bumps, release builds, spec/ADR changes beyond this audit record.

## Testing

- Layer: documentation tier.
- Proof: `npm run lint:docs`, `npm run docs:build`, `npm run lint:specs`.

## Files

| File | Role |
| --- | --- |
| `README.md` | Flow Home overview row and roadmap link |
| `docs/site/07.reference/01.settings-and-privacy.md` | Hidden Share/skills flag rows |
| `docs/site/01.start/02.feature-tour.md` | README auto-open and screenshot |
| `docs/site/02.writing/01.writing.md` | Page view and review comment screenshots |
| `docs/site/05.knowledge/01.knowledge-and-views.md` | Flow Home cockpit screenshot |
| `docs/site/10.releases/index.md` | Roadmap link |
| `docs/site/shots/*.png` | New feature screenshots |
