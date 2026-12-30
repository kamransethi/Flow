# 2026-12-30 — RBC fixture cleanup

Replaced the branded artwork in the shared E2E image fixture with a neutral landscape while preserving its path and linked-file test coverage.

## What changed

- `src/__tests__/e2e/fixtures/sample-image.png` now contains a generated, non-branded landscape.
- `specs/266-home-share-flag/debug.md` records the fixture source and validation.

## Verification

- `npm run test:e2e -- 28-linked-file-health`: passed.
- `npm run test:e2e -- 44-feature-tour-open-readme`: failed twice during VS Code launch, before opening the workspace or interacting with the fixture.
- The final gate is pending the committed change.

## Next

- Commit and push this follow-up on `home-share-flag`, then run `npm run gate`.
- Wait for the serial finish token before merging.
