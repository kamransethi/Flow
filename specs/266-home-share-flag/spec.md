# Feature Specification: home-share-flag

**Spec**: `266-home-share-flag`
**Mockup**: `(manual)`
**Created**: 2026-12-30
**Status**: Implemented (2026-12-30)
**Workflow**: spec-kit
**Surfaces**: Flow Home sidebar; VS Code user/workspace settings
**Default state**: `flow.home.share.enabled` is false; the Share strip, card, share-derived attention/badge signals, and Home background share checks are off.
**Visual evidence**: `specs/266-home-share-flag/evidence/share-disabled.png`
**Distinct from X by Y**: Distinct from hiding Flow Home because this gates only sharing in Home; the rest of Home and explicit share commands remain available.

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

- **Goal**: Keep the half-baked Share feature out of Flow Home by default while retaining an explicit opt-in feature flag.
- **Scope**: Add hidden boolean setting `flow.home.share.enabled`, default `false`; gate the Home Share strip/card, share-related attention and badge signals, and Home's automatic share reads/checks.
- **Assumptions / exclusions**: The flag is manually configurable in VS Code settings but not exposed in Flow's Settings webview. Existing share commands and their underlying behavior remain available and unchanged. Turning the flag on while Home is open refreshes the panel and may start its remote check.
- **Confirmed paraphrase**: The owner approved a default-off setting. When disabled, all Share UI and Home-generated share signals/checks are suppressed; explicit sharing commands remain untouched.

## Approaches considered

- **Option 1**: Internal constant, not configurable. Rejected because the owner selected a feature flag that can be enabled for opt-in testing.
- **Option 2**: Hide only the strip and card while retaining share alerts, badges, and checks. Rejected because those surfaces would continue exposing the half-baked feature.
- **Chosen**: Hidden VS Code setting `flow.home.share.enabled`, default false, gates Home's share surfaces and background activity while preserving explicit commands.

## Problem

Flow Home currently shows the Share status strip and card and can surface sharing attention/badge states and run an automatic remote check. This exposes an unfinished feature to users without an opt-out or rollout flag.

## User scenarios

- As a Flow user, I want sharing hidden by default so an unfinished feature does not appear in my Home panel.
- As a tester, I want to opt into the feature by setting `flow.home.share.enabled` to true so I can continue evaluating it.

## Requirements

- **FR-001**: Declare `flow.home.share.enabled` as a hidden boolean setting with a default of false.
- **FR-002**: When enabled, preserve the current Home Share strip/card and its existing share-derived attention and badge behavior.
- **FR-003**: When disabled, omit the Share strip/card and all share-derived attention and badge signals, and skip Home's automatic share reads and remote checks. Unrelated Home content and graph-error attention/badges must continue to work.
- **FR-004**: The setting must not disable or alter explicit share commands.
- **FR-005**: Changing the setting while Home is active refreshes the panel; enabling it starts the normal Home remote check.

## Clarifications

- The owner selected the hidden VS Code setting and confirmed the full Home-surface gating behavior on 2026-12-30.

## Acceptance criteria

- **AC-001** (FR-001): The settings registry and generated schema declare `flow.home.share.enabled` as boolean, default false, and `uiVisible: false`; `getExtensionConfig()` returns false when unset.
- **AC-002** (FR-002, FR-003): Home snapshot tests prove the disabled state contains no Share model, share attention, or share-derived badge, while graph-error attention/badge remains; the enabled state retains current Share behavior.
- **AC-003** (FR-003, FR-005): Focused tests prove the Home background remote check is skipped while disabled and can run when enabled; the default Home badge read has no share-derived signal.
- **AC-004** (Journey, FR-002, FR-003): In real VS Code, the shipped default Home panel has no Share strip/card; setting the flag to true renders both.
- **AC-005** (FR-004): With the setting false, all existing explicit share command registrations remain present and their implementations are not gated by this setting.

## Out of scope

- Reworking, removing, or changing the semantics of the share commands or Git sharing service.
- Redesigning the Flow Home panel or changing non-share Home sections.
- Exposing the flag in the Flow Settings webview.

## Testing

- Layer 1: focused Jest tests for registry/config, Home snapshot behavior, and background checks.
- Layer 3: `npm run test:e2e -- src/__tests__/e2e/36-flow-home.spec.ts` verifies both default-off and setting-enabled surfaces in real VS Code.
- Gate: `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `src/config/settingsRegistry.ts` | Declare hidden default-off feature flag |
| `src/config/extensionConfig.ts` | Type the setting on `ExtensionConfig` |
| `package.json` | Generated settings schema |
| `src/features/home/homeSources.ts` | Avoid share reads and share badge signals while disabled |
| `src/features/home/homeSnapshot.ts` | Gate share snapshot/model and derived Home signals |
| `src/features/home/flowHomeView.ts` | Gate Home's automatic remote check |
| `src/features/home/flowHome.ts` | Refresh and opt-in remote check when the flag changes |
| `src/__tests__/config/settingsRegistry.test.ts` | Registry/schema assertions |
| `src/__tests__/config/extensionConfig.test.ts` | Default config assertion |
| `src/__tests__/features/home/homeSnapshot.test.ts` | Disabled and enabled model behavior |
| `src/__tests__/features/home/homeSourcesFlags.test.ts` | Hidden-badge and share-read gating |
| `src/__tests__/features/home/flowHome.test.ts` | Live enable check and unchanged commands |
| `src/__tests__/features/home/flowHomeViewProvider.test.ts` | Background check gating |
| `src/__tests__/features/home/flowHomeView.test.ts` | Existing snapshot/controller behavior |
| `src/__tests__/e2e/36-flow-home.spec.ts` | Real VS Code default-off assertion |
| `specs/266-home-share-flag/evidence/share-disabled.png` | Default-off Flow Home visual evidence |
| `specs/266-home-share-flag/review.md` | Independent review record |
| `harness/state/handoffs/2026-12-30-home-share-flag.md` | Session handoff |
| `harness/state/feedback/2026-12-30-home-share-flag.md` | Harness feedback |
