# 2026-12-30 — Home share flag

Implemented the default-off Flow Home Share feature flag; focused tests, acceptance evidence, review and all gate levels pass on the pushed commit.

## What changed

- Added hidden `flow.home.share.enabled` with a false default.
- When disabled, Flow Home skips share reads/checks and omits its Share model and derived signals; existing share commands remain registered.
- Setting changes refresh Home; transitioning on runs the remote check.
- Spec: `specs/266-home-share-flag/`.

## Verification

- Focused Jest: 9 suites, 125 tests passed.
- `npm run test:e2e -- src/__tests__/e2e/36-flow-home.spec.ts`: 2 passed (default off and explicitly enabled).
- `npm run build:debug`: passed after fetching the pinned OpenFlowKit source into ignored `tmp/`.
- Final focused Jest: 17 suites, 146 tests passed; Flow Home E2E: 2 passed.
- All three affected acceptance evidence sets refreshed; `npm run lint:acceptance` and `npm run lint:all` pass.
- Final commit: `d7049c68fbebf3cc020b11ba0d6e1ae460bf6326`.
- Branch `home-share-flag` is pushed and matches `origin/home-share-flag`; base `origin/develop` remains `8f1aebeb668344b1034cf07c7717b7cd0642a742`.
- `npm run gate` on the final commit: passed `build:debug`, `lint:all`, Jest (all suites), Playwright smoke and E2E smoke; HEAD is stamped.

## Next

- Wait for the serial finish token before running `npm run feature:finish`; do not merge to `develop` without it.
