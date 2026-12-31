# Feature Specification: feature-flags-share-skills

**Spec**: `268-feature-flags-share-skills`
**Mockup**: `(manual)`
**Created**: 2026-12-31
**Status**: Implemented (2026-12-30)
**Workflow**: spec-kit
**Surfaces**: Flow Home sidebar, Skills Library panel and command palette entries
**Default state**: `flow.home.share.enabled` and `flow.skills.marketplace.enabled` are both false by default; Share UI, skills marketplace commands/panel and the Home Skills library entry are hidden or inert unless explicitly enabled.
**Visual evidence**: none (no UI, existing Share and Skills library surfaces are hidden by default)
**Distinct from**: spec 266 (`home-share-flag` branch) by integrating the Share flag with the spec-267 cockpit and adding the missing skills marketplace flag.
**Owner decision**: Owner brief 2026-12-30: keep Share and the skills marketplace behind hidden feature flags, disabled by default.
**Hand-test**: set `flow.home.share.enabled` or `flow.skills.marketplace.enabled` to true in settings and reopen Flow Home / run a `flow.skills.*` command.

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

- **Goal**: Keep unfinished Share and skills marketplace features out of the shipped default experience while preserving explicit opt-in flags.
- **Scope**: Add hidden boolean settings `flow.home.share.enabled` and `flow.skills.marketplace.enabled`, default false; gate Flow Home Share model/reads/background checks, the Home Skills library overflow entry, Skills Library opening/commands, and the palette entries for `flow.skills.openLibrary`, `flow.skills.updateAll` and `flow.skills.addSource`.
- **Assumptions / exclusions**: Both flags are manually configurable in VS Code settings but hidden from Flow's Settings webview. Share behavior follows the approved spec 266 scope (explicit share commands remain untouched). Skills marketplace commands stay registered so they never fail as missing commands, but do nothing while disabled; the bundled agent-skill writer commands (`flow.agentMarkdown.addSkill` / `addPresentationSkill`) are not marketplace and remain available. No changes to the cockpit layout, pipeline, or share implementations.
- **Confirmed paraphrase**: Disable Share in Home and the skills marketplace behind default-off hidden flags on top of the landed spec-267 cockpit, while keeping `flow.home.share.enabled` opt-in behavior.

## Approaches considered

- **Option 1**: Reuse the spec 266 Share flag implementation on the current develop tree and add a matching hidden `flow.skills.marketplace.enabled` flag that gates commands, palette entries, Skills Library opening and the Home overflow entry. Chosen: same house pattern as `flow.home.share.enabled` and `flow.autoUpdate.enabled`.
- **Option 2**: Unconditionally remove Share/skills code. Rejected: the owner wants opt-in feature flags rather than deletion.
- **Option 3**: Hide palette entries only. Rejected: the Home Skills library entry and command handlers would still expose the unfinished marketplace.

## Problem

Flow Home exposes the unfinished Share strip/card and the skills marketplace is reachable from the Command Palette and Flow Home header. Spec 267's cockpit landed without Share gating, and the existing Share flag branch is not on `origin/develop`. Users need both unfinished features off by default with explicit opt-in flags.

## User scenarios

- As a Flow user, I open Flow Home and see no Share strip/card and no Skills library overflow entry by default.
- As a Flow user, I open the Command Palette and see no Browse skills library, Update all installed skills or Add skill source entries by default.
- As a tester, I enable `flow.home.share.enabled` to opt into Share in Home or `flow.skills.marketplace.enabled` to use the Skills Library and its commands without reloading the extension semantics.

## Requirements

- **FR-001**: Declare hidden boolean settings `flow.home.share.enabled` (`homeShareEnabled`) and `flow.skills.marketplace.enabled` (`skillsMarketplaceEnabled`) with default false; expose them on `ExtensionConfig` and generated `package.json` schema.
- **FR-002**: When `flow.home.share.enabled` is false, omit Share reads, the Home Share model/strip/card and automatic Home remote checks; when enabled, preserve existing Share behavior.
- **FR-003**: When `flow.skills.marketplace.enabled` is false, omit the Flow Home "Skills library" overflow entry, make `flow.skills.*` handlers inert (including opening the Skills Library), and gate the three palette entries with `when: config.flow.skills.marketplace.enabled`.
- **FR-004**: Turning either flag on while the corresponding surface is live restores the normal behavior without a reload, and explicit Share commands remain registered as in spec 266.
- **FR-005**: Update ADR 0017 and the docs site references that currently claim Flow Home/Skills Library have no feature flags.

## Clarifications

- None; the owner brief fixes both flags as hidden and default-off.

## Acceptance criteria

- **AC-001** (FR-001): Settings registry/config/schema tests assert both hidden boolean flags default false and `getExtensionConfig()` returns false when unset.
- **AC-002** (FR-002): Home source/snapshot/provider/register tests prove Share reads and remote checks are skipped when disabled and restored when enabled, while graph-error behavior remains unaffected.
- **AC-003** (FR-003): Home model/snapshot tests omit the Skills library entry when disabled; skills panel/command tests prove commands are registered but inert while disabled and work when enabled; architecture contributions test asserts the three palette `when` clauses.
- **AC-004** (FR-004): Flow Home config-change test proves enabling Share schedules a refresh and remote check; skills panel/command tests flip the flag live and observe behavior change.
- **AC-005** (Journey, FR-002, FR-003): E2E `36-flow-home.spec.ts` asserts the default Home has no Share strip/card or Skills library entry, and an opt-in smoke test renders Share and the Skills library entry when both flags are enabled.
- **AC-006** (FR-005): ADR 0017 and docs site text no longer claim there is no flag, and `lint:docs` passes.

## Out of scope

- Reworking Share or Skills Library implementations, deleting features, or changing the cockpit layout.
- Exposing either flag in the Flow Settings webview.
- Gating the bundled agent-skill write commands or `flow.skills.sources` storage migration.

## Testing

- Layer: focused Jest tests for registry/config, Home snapshot/sources/provider/register, Skills Library panel and commands; architecture contribution test; real VS Code E2E in `36-flow-home.spec.ts`.
- Proof: `npm test -- src/__tests__/config/settingsRegistry.test.ts src/__tests__/config/extensionConfig.test.ts src/__tests__/features/home src/__tests__/features/skillsLibraryPanel.test.ts src/__tests__/features/skillsHomeCommands.test.ts src/__tests__/architecture/flowHomeContributions.test.ts`; `npm run test:e2e -- src/__tests__/e2e/36-flow-home.spec.ts`; `npm run gate`.
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `src/config/homeSettings.ts` | Hidden default-off `flow.home.share.enabled` flag |
| `src/config/skillsSettings.ts` | Hidden default-off `flow.skills.marketplace.enabled` flag |
| `src/config/settingsRegistry.ts`, `src/config/extensionConfig.ts`, `package.json` | Register both flags and generated schema; gate palette entries |
| `src/features/home/homeSources.ts`, `homeSnapshot.ts`, `homeLeftPanelModel.ts` | Gate Share reads/model and Skills library overflow entry |
| `src/features/home/flowHome.ts`, `flowHomeView.ts` | Gate automatic Share remote checks and refresh on opt-in |
| `src/features/skillsLibraryPanel.ts`, `skillsHomeCommands.ts` | Inert marketplace commands/panel while disabled |
| `docs/adr/0017-flow-home-and-vscode-surfaces.md`, `docs/site/**`, `CHANGELOG.md` | Document the flags |
| `src/__tests__/**` | Focused unit, architecture and E2E coverage |
| `specs/208-evening-mode/acceptance`, `specs/215-usability-fixes/acceptance`, `specs/238-walkthrough-rewrite/acceptance` | Refreshed production-surface evidence after settings/Home edits |
