# Implementation Plan: docs-launch-update

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-31

## Approach

- Extend the `docs-launch-audit` branch (`baa48320`) instead of re-editing its files from develop.
- Apply targeted page edits for facts landed since v2026.12.2701, reusing neutral Flow Sheets evidence as the new screenshot.
- Record missing changelog entries and mark the fonts/themes roadmap documentation debt resolved.

## Architecture and contracts

- No code, settings, message types, state or persistence touched.
- Docs stay on existing VitePress pages, menu, rewrites and anchors.

## Files and layers

- README, `docs/site/**`, `media/walkthrough/**`, `CHANGELOG.md`, `ROADMAP.md`: documentation tier.
- `specs/273-docs-launch-update/**`: spec artifacts and handoff.

## Risks and out of scope

- Existing feature-tour screenshots/videos with non-neutral content are not recaptured; residual reported.
- No deploy, publish, release build, version bump or product changes.
