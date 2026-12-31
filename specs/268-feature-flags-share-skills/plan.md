# Implementation Plan: feature-flags-share-skills

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-31

## Approach

- Bring the spec 266 Share flag code onto the current spec-267 cockpit (`homeSettings.ts`, config fields, Home source/snapshot/provider/register gates) without reverting the tier-1 `readHomeBadge`.
- Add the parallel hidden `flow.skills.marketplace.enabled` flag: settings registry/config/schema, Home overflow gating, inert `flow.skills.*` handlers and palette `when` clauses.
- Update ADR 0017/docs text and add focused Jest + E2E assertions.

## Architecture and contracts

- Settings registry is the single source of truth; regenerate `package.json` schema with `npm run generate:settings-schema`.
- No message or payload changes. `HomeSources`/`LeftPanelInput` gain boolean flag inputs.
- Commands stay registered (no missing-command errors); palette visibility uses the VS Code `config.flow.skills.marketplace.enabled` when-clause like `flow.update.check`.

## Files and layers

- Config: `src/config/homeSettings.ts`, `src/config/skillsSettings.ts`, `settingsRegistry.ts`, `extensionConfig.ts`, `package.json`.
- Home host/model: `src/features/home/homeSources.ts`, `homeSnapshot.ts`, `homeLeftPanelModel.ts`, `flowHome.ts`, `flowHomeView.ts`.
- Skills host: `src/features/skillsLibraryPanel.ts`, `src/features/skillsHomeCommands.ts`.
- Tests: config tests, `src/__tests__/features/home/*`, `features/skills*.test.ts`, `architecture/flowHomeContributions.test.ts`, `e2e/36-flow-home.spec.ts`.
- Docs: ADR 0017, `docs/site/05.knowledge/01.knowledge-and-views.md`, `docs/site/04.ai/01.ai.md`.

## Risks and out of scope

- E2E default test currently expects Share absent is new; opt-in smoke uses settings passed at launch.
- Explicit Share commands (`flow.home.share.*`, `flow.git.saveAndSync`) are intentionally left registered per spec 266.
- No new UI or mockup; visual evidence is not applicable.
