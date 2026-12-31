# Flow review — home-share-flag

**Base SHA**: `8f1aebeb668344b1034cf07c7717b7cd0642a742`
**Reviewed diff**: feature worktree `home-share-flag` against the base SHA, including its untracked spec and harness fragments.
**Reviewer context**: code-review agent `0723182e-cc8a-48f6-ba02-3507c716b0f0`. Its first attempt was against the clean main checkout; the same reviewer then inspected the correct feature worktree.

After the initial review, the Home settings entries were moved unchanged into `src/config/homeSettings.ts` to keep `settingsRegistry.ts` under the enforced 800-line limit, the stale walkthrough E2E assertion and matching acceptance wording were aligned to the existing rendered copy, and gate-discovered test failures were fixed without relaxing safety boundaries. No walkthrough product copy changed. These follow-ups are covered by the separate review below.

## Files inspected

- `specs/266-home-share-flag/{spec.md,plan.md,tasks.md,checklist.md}`
- `package.json`
- `src/config/{settingsRegistry.ts,extensionConfig.ts}`
- `src/features/home/{homeSources.ts,homeSnapshot.ts,flowHomeView.ts,flowHome.ts}`
- `src/__tests__/config/{settingsRegistry.test.ts,extensionConfig.test.ts}`
- `src/__tests__/features/home/{homeSnapshot.test.ts,homeSourcesFlags.test.ts,flowHome.test.ts,flowHomeView.test.ts,flowHomeViewProvider.test.ts}`
- `src/__tests__/e2e/36-flow-home.spec.ts`
- `harness/state/{handoffs/2026-12-30-home-share-flag.md,feedback/2026-12-30-home-share-flag.md}`

## Findings and resolutions

- **CLEAR** — no actionable findings; no owner dispositions required.

## Initial review verification

- Focused Jest: 9 suites, 125 tests passed.
- Flow Home E2E: 2 passed (default-off and explicitly enabled).
- `npm run build:debug`: passed.

## Follow-up review after gate-failure fixes

**Reviewed diff**: final worktree against base SHA `8f1aebeb668344b1034cf07c7717b7cd0642a742`.
**Reviewer context**: fresh code-review agent in this session; returned CLEAR.

The follow-up review inspected the settings extraction, Home gating paths, canonicalized sheet-write paths and regression coverage, real-git test helpers, generated settings schema, acceptance evidence, and spec/harness artifacts.

**Findings**: CLEAR — no significant issues found.

**Focused evidence**: lint passed; sheet writer and handler suites passed (16 tests); three real-git suites passed (29 tests); Home/settings suites passed (146 tests); Flow Home E2E passed (2 tests).

**Final gate**: `npm run gate` passed build, lint, Jest, Playwright smoke, and E2E smoke on commit `d7049c68fbebf3cc020b11ba0d6e1ae460bf6326`; HEAD was stamped.

A final test-only adjustment made the Home evidence screenshot opt-in through `FLOW_CAPTURE_ACCEPTANCE`, preventing random test-workspace titles from dirtying clean gate runs. It was validated with the Home E2E both with and without capture enabled; the final clean-commit gate passed.

## Follow-up review — neutral fixture replacement

**Reviewed diff**: follow-up changes against base SHA `67d472d0241e68ffc792b39094c2d2a65639849b`.
**Reviewer context**: fresh read-only code-review subagent launched for this change; the task result did not expose a separate session identifier.

**Files inspected**: replacement image, `sample.md`, E2E launcher, linked-file-health test, the debug note, and the new handoff and feedback records.

**Findings**: CLEAR — no significant issues found.

**Focused evidence**: linked-file-health E2E passed; `lint:docs` and `lint:specs` passed.

**Residual risk**: `44-feature-tour-open-readme` failed twice at VS Code launch before workspace interaction; it did not validate the replacement.

The first full gate found a copy-guard hit in the new text records. The wording and state-record filenames were made brand-neutral; the guard is included in the next full gate.

## Merge integration on fresh develop

**Base**: fresh `origin/develop` (`3ac63b7300532e57a06429f0a2d30722f7e8fa31`), including spec 267 left-panel cockpit and spec 268 Share/skills marketplace flags.

**Resolution**: overlapping settings, Home host/test and E2E files take develop's spec 267 + spec 268 implementation so the cockpit stays and both `flow.home.share.enabled` and `flow.skills.marketplace.enabled` remain hidden and off by default. Branch-unique fixes remain: canonicalized sheet-write paths, bare-remote real-git test helpers, and this spec's artifacts. The default-off E2E capture is opt-in and refreshes `evidence/share-disabled.png` on the merged cockpit surface.
