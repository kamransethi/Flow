# 2026-12-30 — Home share flag

Implemented the default-off Flow Home Share feature flag; focused tests, acceptance evidence, review and all gate levels pass. The dirty worktree prevented the required committed-HEAD stamp.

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
- `npm run gate`: passed `build:debug`, `lint:all`, Jest (all suites), Playwright smoke and E2E smoke. The tree was dirty, so the gate did not stamp HEAD.

## Next

- Commit and push the ready feature branch, then rerun `npm run gate` on the clean committed HEAD to obtain the required stamp.
- Wait for the serial finish token before merging to `develop`; do not run `feature:finish` without it.
