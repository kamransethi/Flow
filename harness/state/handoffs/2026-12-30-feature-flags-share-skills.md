# 2026-12-30 — feature-flags-share-skills (spec 268)

Implemented the default-off feature flags for Share and the skills marketplace on top of spec 267's landed cockpit (base `origin/develop` `83fddab5`).

## What changed

- `flow.home.share.enabled` (hidden, default false): Flow Home omits Share reads, Share strip/card model and automatic remote checks; enabling it refreshes Home and starts the normal remote check. Explicit share commands remain registered as in spec 266's approved scope.
- `flow.skills.marketplace.enabled` (hidden, default false): Flow Home hides the "Skills library" overflow entry; `flow.skills.*` handlers are registered but inert (Skills Library panel does not open); the palette entries `flow.skills.openLibrary`, `flow.skills.updateAll` and `flow.skills.addSource` are gated with `when: config.flow.skills.marketplace.enabled`. Bundled agent-skill writer commands are untouched.
- Registry/config schema regenerated; ADR 0017, docs site and CHANGELOG updated; acceptance evidence refreshed for specs 208/215/238 because their listed production surfaces changed.
- Spec: `specs/268-feature-flags-share-skills/`.

## Verification

- Focused Jest: 24 suites / 244 tests passed (config, Home, skills panel/commands, architecture, sheetWrite).
- E2E: `npm run test:e2e -- src/__tests__/e2e/36-flow-home.spec.ts` 3 passed, including default-off and flags-enabled smoke.
- Acceptance verify: specs 208, 215 and 238 re-verified.
- `npm run lint:all` passed.
- `homeStatusWrite.test.ts` conflict test now forces a future mtime before undo (Windows coarse mtime made the two writes share a tick; pre-existing flake reproduced on clean develop).
- Gate: `npm run gate` on the committed HEAD.

## Residuals

- No publish/release/version bump.
- Spec 266's separate branch remains unmerged; its Share flag behavior is integrated here with the spec-267 tier-1 badge.
