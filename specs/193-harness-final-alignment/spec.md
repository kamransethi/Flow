# Feature Specification: Harness final alignment — one home per record

**Spec**: `193-harness-final-alignment`
**Mockup**: `(manual)`
**Created**: 2026-12-21
**Status**: Implemented (2026-12-21)
**Workflow**: spec-kit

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

The owner audited the complete harness against the target factory model, as the closing round after specs 185, 189 and 192. The model: a superpowers-inspired software factory running on local agent runners with cost effectiveness in mind, a lean harness that automatically manages development-environment records such as ADRs, all feature-related things in `specs/`, all ADRs in `docs/adr/`, and software management records (state, feedback, wave queue) in `harness/`. The mechanical core is already healthy — `npm run lint:docs`, `lint:specs`, `lint:acceptance`, `lint:evals` and `lint:adr-catalog` are green over 90 guidance files, 13 specs, 7 acceptance checklists, 14 eval tasks and 27 ADRs, and the 28-file harness Jest suite covers every rule — so this is a closing revision, not another rebuild: every record type gets exactly one home, deferred debt is finished instead of re-carried, and doc-only work stops paying the code gate.

- **Goal**: make this the last harness revision: one home per record type (all ADRs in `docs/adr/`; every feature artifact — acceptance evidence and cost included — under specs/<NNN>-<name>/), a cheap docs-only gate tier, an `adr:new` scaffold so the harness auto-manages ADR creation, a post-implementation harness self-evaluation record, and closure of every deferred follow-up now sitting in `harness/state/STATE.md`.
- **Scope**: `harness/` scripts, libs, checks, config, state and docs; the seven generic vendored skills; `skills-lock.json`; Understanding backfill in specs 185 and 188; ADR 0029; and the path sweeps that keep every moved reference resolving across `AGENTS.md`, `CONTRIBUTING.md`, `harness/HARNESS.md`, `harness/README.md`, `harness/docs/WORKFLOW.md`, `harness/docs/ACCEPTANCE.md`, the eval task bank and historic spec prose.
- **Assumptions / exclusions**: no application code under `src/` changes; the 337 open acceptance items in the two visual-uplift checklists move unchanged and stay open (the owner will run a separate UX assessment for them); CI runners stay rejected; "docs\ADR" means the existing `docs/adr/` folder — same path on this filesystem, no case rename; moved ADR content is relocated, not rewritten.
- **Confirmed paraphrase**: the owner confirmed four decisions: keep local runners and make doc-only gates cheaper instead of adding CI; move everything about a feature into its spec folder, cost included; leave the open visual-uplift acceptance rows to an owner-run UX assessment; and add `adr:new` plus a harness step that self-evaluates after each implementation and proposes fixes where things repeatedly failed or could be improved.

## Approaches considered

- **ADR home**: (1) consolidate all ADRs into `docs/adr/` (chosen — the owner's stated model), (2) keep the two-folder split with one generated index (rejected: two homes for one record type is the drift this audit closes), (3) move everything into `harness/docs/adr/` (rejected: the owner wants ADRs, product and process alike, under `docs/adr/`). <!-- lint-docs-ignore -->
- **Cost records**: (1) `feature:finish` appends the run's row to the owning spec's own cost file after the merge (chosen — keeps the post-merge append ordering that removed the `COSTS.md` merge conflict in spec 192, and a spec folder is touched by one branch at a time), (2) keep the central ledger `harness/state/COSTS.md` (rejected: per-feature data in a central management file is exactly what the owner asked to move), (3) write cost into branch notes (rejected: `finish-feature.js` deletes them at finish). <!-- lint-docs-ignore -->
- **Docs-only gate cost**: (1) a path-scoped validation tier that replaces the always levels when every changed file is documentation (chosen; amends ADR 0022's tier model), (2) skip flags (rejected for the same reason ADR 0019 rejected a `--skip-gate` flag), (3) do nothing (rejected: a Markdown-only commit then still pays `build:debug`, full Jest, Playwright and E2E smoke).
- **Open acceptance rows**: (1) add a not-retained disposition and close them here (rejected by the owner: a fresh UX assessment will decide their fate), (2) verify all 337 items (deferred to that assessment), (3) move the checklists unchanged with their specs (chosen).
- **Self-evaluation**: (1) an append-only friction record in `harness/state/`, one row per finished run, written by the finishing agent, with repeated friction graduating into `STATE.md` Next or a fix spec (chosen: durable, cheap, honest), (2) a gate level that fails on repeated friction (rejected: a lint cannot judge friction quality), (3) transcript-based eval grading (rejected permanently in FR-011).
- **ADR creation**: (1) an `adr:new` scaffold next to `spec:new` reusing the catalog's id scan (chosen), (2) template-only manual creation (rejected: the owner explicitly asked the harness to auto-manage ADR creation), (3) a generator that rewrites ADR bodies (rejected: only the index and catalog are generated, per `docs/adr/README.md`).

## Problem

The harness machinery is green, but the audit found twelve deviations from the owner's model:

1. ADRs live in two homes: 22 app ADRs in `docs/adr/` and 5 harness ADRs (0009, 0019, 0022, 0025, 0027) in `harness/docs/adr/`, with two READMEs describing a two-folder rule and the generated catalog `harness/docs/adr-catalog.tsv` sitting outside the ADR folder. <!-- lint-docs-ignore -->
2. Per-feature acceptance artifacts (manifests, checklists, evidence JSON, screenshots for 7 features) live in `harness/acceptance/`, outside the specs that own them; `AGENTS.md` says `specs/<NNN>-<name>/` is the only home for feature artifacts. <!-- lint-docs-ignore -->
3. Per-feature cost rows live in the central ledger `harness/state/COSTS.md` instead of with the feature that produced them. <!-- lint-docs-ignore -->
4. `harness/config/validation.json` runs `build:debug`, `lint:all`, full Jest, Playwright smoke and E2E smoke for every change, so a docs-only commit pays the same gate as a code change — against the cost-effectiveness requirement.
5. `harness/config/waves.json` still lists five done waves whose spec and plan paths (specs/175-arch-wave-0-baseline through specs/179-arch-wave-4-freshness-ratchet) no longer exist in the tree; no check validates them.
6. Seven generic vendored skills (`banner-design`, `brand`, `design`, `design-system`, `slides`, `ui-styling`, `ui-ux-pro-max`) form a self-referencing third-party cluster no Flow-owned skill or harness doc depends on, still deferred in `STATE.md` Next since spec 189; `skills-lock.json` also still lists `stop-slop`, which has no folder in `.opencode/skills/`.
7. The shrink-only Understanding baseline `harness/checks/baselines/spec-understanding-baseline.json` still exempts specs 185 and 188, which have no `## Understanding` — the backfill promised in `STATE.md` Next never happened.
8. "Consider transcript/independence eval grading" has been carried as an open consideration since spec 189 instead of a recorded decision.
9. `visual-uplift.md` keeps 269 unchecked items and `visual-uplift-phase-2.md` 68, open since 2026-12-19/20 with no disposition path; per the owner's answer these stay open for a separate UX assessment and are not closed here, but they must move with their specs and stop being re-listed as unowned debt.
10. `AGENTS.md` never links the owner guide `harness/HARNESS.md`, and the `harness/githooks/pre-commit` echo says "tests run on push" although no push is part of the flow and tests actually run in the gate.
11. ADR creation is manual — copy a template, find the next free number across two folders — although the owner's model has the harness auto-managing ADRs end to end.
12. Nothing makes the harness self-evaluate: friction an agent hit (a confusing lint, a missing recipe, a repeated failure) is not recorded anywhere, so the same friction is rediscovered run after run and the harness is rewritten wholesale instead of improved in place.

## User scenarios

- As the owner, every record about a feature — spec, plan, tasks, mockup, acceptance evidence, screenshots and the run's cost — is in one `specs/<NNN>-<name>/` folder, and all 27+ ADRs are in one `docs/adr/` folder with one generated index.
- As the owner, a Markdown-only harness or spec change gates in minutes on the documentation levels instead of paying build, full Jest, Playwright and E2E.
- As the owner, I create a new ADR with one `adr:new` command that picks the next free id and refreshes the catalog.
- As a finishing agent, I record the harness friction of my run (or `none`) in one append-only file, so repeated failures and improvement ideas become visible and graduate into fixes.
- As a later agent, `STATE.md` Next no longer re-carries follow-ups that were planned but never done; what is left is short and true, and moved paths still resolve because every reference was swept in the same change.

## Requirements

- **FR-001**: All ADRs shall live in `docs/adr/` only. The five `harness/docs/adr/` records and both ADR READMEs' two-folder rule are consolidated: `harness/docs/adr/` is deleted, the generated catalog moves to docs/adr/adr-catalog.tsv, `harness/lib/adrCatalog.js` reads one directory, and `harness/gen/generate-adr-catalog.js`, `harness/checks/lint-docs.js`, `harness/evals/tasks/adr-for-decision.json`, `CONTRIBUTING.md`, `harness/HARNESS.md`, `harness/README.md`, `harness/docs/WORKFLOW.md` and the historic spec prose citing the old paths are updated in the same change so every reference resolves. <!-- lint-docs-ignore -->
- **FR-002**: A new ADR 0029 shall record the single-home decision (amending ADR 0019's placement table and covering the acceptance and cost relocations), with ADR 0019 gaining the matching `amendedBy` metadata and the catalog regenerated.
- **FR-003**: A new `adr:new` command shall scaffold the next free `docs/adr/` record with valid front matter, the template sections from `docs/adr/README.md` and a catalog refresh, reusing the id scan in `harness/lib/adrCatalog.js`; its logic lives in `harness/bin/` with a test in `harness/tests/`.
- **FR-004**: Per-feature acceptance artifacts (frame manifests, checklists, evidence JSON and screenshot folders) shall move from `harness/acceptance/` into each owning spec's acceptance subfolder for all seven existing features, with `harness/bin/acceptance.js`, `harness/lib/acceptance.js`, `harness/checks/lint-acceptance.js`, `harness/docs/ACCEPTANCE.md`, `harness/HARNESS.md`, `harness/README.md` and `AGENTS.md` updated to the new paths; `harness/acceptance/` disappears, leaving `harness/docs/ACCEPTANCE.md` as the format guide; the two open visual-uplift checklists move unchanged and stay open. <!-- lint-docs-ignore -->
- **FR-005**: Feature cost shall be recorded by the owning spec: `harness/bin/start-feature.js` records the associated spec (inferred from a matching `specs/<NNN>-<name>/` folder or given explicitly) in the worktree's own git directory next to the gate stamp, `harness/lib/finishFeature.js` appends the run's cost row to that spec's cost file after the merge in the same post-merge ordering spec 192 established, an unassociated branch is refused with a message naming the fix, `harness/state/COSTS.md` is retired (history stays in git, aggregation becomes a search over the per-spec cost files), and waves pass their manifest spec so wave runs record cost the same way. <!-- lint-docs-ignore -->
- **FR-006**: The harness shall self-evaluate after each implementation: the finishing agent appends one row — date, spec, one-line friction note or `none`, optional proposed fix — to a new append-only harness/state/HARNESS-FEEDBACK.md; the finish step is added to `.agents/skills/flow-build/SKILL.md`, `.opencode/agents/flow-wave.md` and the `harness/HARNESS.md` lifecycle; `harness/docs/WORKFLOW.md` says repeated friction graduates into `STATE.md` Next or a fix spec. The record is instructional plus durable: no check claims to judge friction quality. <!-- lint-docs-ignore -->
- **FR-007**: `harness/config/validation.json` and `harness/lib/validation.js` shall select a documentation tier when every changed file is Markdown or a spec/mockup artifact: the gate then runs only the documentation lints and the harness Jest suite, stamps the tier it ran, and keeps the current always levels unchanged for any change touching code; ADR 0022 is amended for the new tier.
- **FR-008**: `harness/config/waves.json` shall keep only the wrapper settings (`base`, `agent`) and no wave entries: the five done waves with their dangling specs/175-179 pointers are removed (history stays in git), and a future wave is declared fresh with existing spec paths.
- **FR-009**: The seven generic vendored skills shall be pruned from `.opencode/skills/` (`banner-design`, `brand`, `design`, `design-system`, `slides`, `ui-styling`, `ui-ux-pro-max`) and `skills-lock.json` shall be reconciled: those seven entries and the stale `stop-slop` entry removed; Flow-owned skills stay out of the lock so `lint:docs` keeps scanning them.
- **FR-010**: `specs/185-harness-specs-evals/spec.md` and `specs/188-bpmn-editor-features/spec.md` shall gain concrete `## Understanding` sections written from their recorded content, and `harness/checks/baselines/spec-understanding-baseline.json` shall keep an empty spec list.
- **FR-011**: `harness/evals/README.md` shall record that transcript/independence-based eval grading is rejected — artifact-based evals only — with the reason, closing the standing "consider" from `STATE.md` Next.
- **FR-012**: The routers shall tell the new truth: `AGENTS.md` links `harness/HARNESS.md` and its scope table names the acceptance and cost homes under `specs/<NNN>-<name>/`; the `harness/githooks/pre-commit` echo no longer claims push-time tests; `harness/HARNESS.md` and `harness/README.md` records tables describe the single homes; `harness/state/STATE.md` Next drops every follow-up absorbed by this spec.

## Clarifications

- **Owner decisions (2026-12-21)**: local runners stay, no CI — add the cheap docs tier instead; move everything feature-related into the spec folder including cost; the open visual-uplift acceptance rows are ignored here, the owner will run another UX assessment; add `adr:new`, and the harness shall self-evaluate after each implementation and propose fixes where things repeatedly failed or could improve.
- **docs\ADR** is the existing `docs/adr/` folder; on this filesystem the path is identical, so no rename churn.
- **Cost retirement**: `harness/state/COSTS.md` rows are not migrated into specs; git history keeps the ledger, and new rows land only in the owning spec's cost file. The aggregate view is a search over the per-spec cost files. <!-- lint-docs-ignore -->
- **Acceptance rows**: the 337 open items keep their open state after the move; no disposition mechanism is added in this spec.
- **Self-evaluation honesty**: the feedback record is a durable file plus skill instructions, in the two-layer spirit of `harness/HARNESS.md § Mechanically enforced vs instructional`; a test asserts the file, its header and the skill step, not the quality of what agents write.
- **Dogfooding**: this spec's own `feature:finish` is the first run recorded in this spec's cost file and the first friction row in the new feedback file.
- **Historic prose**: specs 181, 185, 189 and 192 cite moved paths; their file tables and prose get path updates only — no history rewriting beyond resolvable references.
- **ADR split**: the two decisions came out as separate records — ADR 0029 (one home per record, amending 0019) and ADR 0030 (documentation validation tier, amending 0022) — so each amends its own parent.
- **Playwright capture paths**: the four Playwright specs that capture acceptance screenshots (`src/__tests__/playwright/`) were updated to the moved screenshot folders; the production code under `src/` is unchanged.

## Acceptance criteria

- **AC-001** (FR-001): `harness/docs/adr/` no longer exists, all 29 ADRs are in `docs/adr/`, a search for `harness/docs/adr` over tracked files returns only this spec's marked migration notes, and `npm run lint:adr-catalog` and `npm run lint:docs` pass. <!-- lint-docs-ignore -->
- **AC-002** (FR-002): ADR 0029 has `amends: ["0019"]`, ADR 0019 lists 0029 in `amendedBy`, and the regenerated index and catalog pass `npm run lint:adr-catalog`.
- **AC-003** (FR-003): a new harness test proves the scaffold picks the next free id, writes valid front matter and refuses a taken id or malformed name; `npm test -- harness/tests` covers it in the suite.
- **AC-004** (FR-004): every one of the seven features' manifests, checklists, evidence and screenshots lives under its owning spec's acceptance folder, `harness/acceptance/` is gone, `npm run lint:acceptance` passes on the moved checklists with the two visual-uplift files still open, and `harness/tests/acceptance.test.ts` proves the new path math for `mockup:new` and `acceptance:verify`. <!-- lint-docs-ignore -->
- **AC-005** (FR-005): `harness/tests/finishFeature.test.ts` proves the cost row lands in the owning spec's cost file after the merge, an unassociated branch is refused with the fix named, no row is written to `harness/state/COSTS.md`, and a wave-associated run records into the wave's spec; `harness/state/COSTS.md` is deleted. <!-- lint-docs-ignore -->
- **AC-006** (FR-006): the new feedback file exists with its header; `harness/tests/factorySkills.test.ts` asserts the finish step in `.agents/skills/flow-build/SKILL.md` and `.opencode/agents/flow-wave.md`; `npm run lint:docs` passes.
- **AC-007** (FR-007): `harness/tests/validation.test.ts` and `harness/tests/gate.test.ts` prove an all-Markdown change selects the documentation tier and any code change keeps the full levels, the stamp records the tier, and ADR 0022's amendment is recorded in the catalog.
- **AC-008** (FR-008): `harness/config/waves.json` contains no wave entries and no dangling spec pointers; `harness/tests/waveQueue.test.ts` and `harness/tests/waveCli.test.ts` pass, and `npm run wave:next` reports no pending wave cleanly.
- **AC-009** (FR-009): the seven skill folders and their `skills-lock.json` entries are gone including `stop-slop`; `npm run lint:docs` passes; `.opencode/skills/` contains only Flow-owned skills.
- **AC-010** (FR-010): specs 185 and 188 have concrete Understanding sections, `harness/checks/baselines/spec-understanding-baseline.json` has an empty list, and `npm run lint:specs` passes with no baseline exemption left.
- **AC-011** (FR-011): `harness/evals/README.md` records the rejection with its reason, and `npm run lint:evals` passes.
- **AC-012** (FR-012): `AGENTS.md` links `harness/HARNESS.md`, the pre-commit echo matches reality, `harness/state/STATE.md` Next contains no follow-up absorbed by this spec, and `npm run lint:docs` passes.
- **AC-013** (FR-001–FR-012): `npm test -- harness/tests`, `npm run lint:all` and `npm run gate` are green on the implementing HEAD, and `npm run feature:finish` merges through the normal lifecycle, recording this run's cost row in this spec's own cost file.

## Out of scope

- CI runners of any kind (rejected by the owner's decision; the only GitHub workflow stays `docs/site` deploy on release tags).
- Closing, verifying or descoping the 337 open visual-uplift acceptance items — the owner will run a separate UX assessment.
- Application code under `src/`, product UI, design tokens, bundled product skills under `skills/`, or visual screenshots.
- The active unrelated worktrees (`wikilinks-core`, `manual-cli-install`, `ux-copy-cleanup`); they are not touched or merged here.
- Drafting the `[Unreleased]` CHANGELOG (release flow, tracked in `STATE.md` Next).
- Renaming `docs/adr/` letter case, rewriting ADR or historic spec content beyond resolvable path updates, and migrating old `COSTS.md` rows into specs.

## Testing

- Layer: harness Jest — `harness/docs/TESTING.md § Layer 1 — Jest unit tests`; plus the live-tree lints the harness already runs.
- AC-001: `npm run lint:adr-catalog`, `npm run lint:docs`, and a tracked-file search proving no live `harness/docs/adr` reference remains. <!-- lint-docs-ignore -->
- AC-002: `npm run generate:adr-catalog` then `npm run lint:adr-catalog`.
- AC-003: the new scaffold test in `harness/tests/`, run with `npm test -- harness/tests`.
- AC-004: `npm run lint:acceptance` and `npm test -- harness/tests/acceptance.test.ts`.
- AC-005: `npm test -- harness/tests/finishFeature.test.ts`, `harness/tests/waveCli.test.ts`.
- AC-006: `npm test -- harness/tests/factorySkills.test.ts` and `npm run lint:docs`.
- AC-007: `npm test -- harness/tests/validation.test.ts`, `harness/tests/gate.test.ts`.
- AC-008: `npm test -- harness/tests/waveQueue.test.ts` and `npm run wave:next` (reports no pending wave).
- AC-009: `npm run lint:docs` and a directory check of `.opencode/skills/`.
- AC-010: `npm run lint:specs`.
- AC-011: `npm run lint:evals`.
- AC-012: `npm run lint:docs` and review of `AGENTS.md`, `harness/HARNESS.md`, `harness/state/STATE.md`.
- Full verification: `npm test -- harness/tests`, `npm run lint:all`, then `npm run gate` and `npm run feature:finish`.

## Files

| File | Role |
| --- | --- |
| `docs/adr/` | Single ADR home: the five moved records join the 22 app ADRs |
| `docs/adr/adr-catalog.tsv` | Generated catalog in the ADR home |
| `docs/adr/0029-one-home-per-record.md` | New decision ADR amending ADR 0019 |
| `docs/adr/0030-documentation-validation-tier.md` | New decision ADR amending ADR 0022 |
| `docs/adr/0019-harness-lifecycle-and-acceptance.md` | `amendedBy` 0028; placement, cost and acceptance paths updated |
| `docs/adr/0009-agent-docs-and-recipes.md` | Doc-lint scope sentence for the single ADR home and spec acceptance folders |
| `docs/adr/0022-validation-levels-and-cross-platform-e2e.md` | `amendedBy` 0029; documentation tier noted |
| `harness/lib/adrCatalog.js` | One ADR directory; catalog path under `docs/adr/`; `createAdr` scaffold and next-id scan |
| `harness/lib/featureSpec.js` | Worktree→spec association read/write, spec validation and name matching |
| `harness/gen/generate-adr-catalog.js` | Writes index and catalog in the ADR home |
| `harness/bin/adr-new.js` | New `adr:new` scaffold entry point |
| `harness/checks/lint-docs.js` | ADR path resolution and guidance scope for the single homes |
| `docs/adr/README.md` | Single-home rule; generated index links local files |
| `harness/docs/adr/README.md` | Deleted with the folder it introduced | <!-- lint-docs-ignore -->
| `harness/docs/adr-catalog.tsv` | Deleted; regenerated under `docs/adr/` | <!-- lint-docs-ignore -->
| `harness/bin/acceptance.js`, `harness/lib/acceptance.js` | Acceptance artifacts created and verified under each owning spec's acceptance folder |
| `harness/checks/lint-acceptance.js` | Lint over the relocated checklists |
| `harness/docs/ACCEPTANCE.md` | Artifact paths under the owning spec |
| `specs/181-visual-uplift/acceptance/`, `specs/182-visual-uplift-phase-2/acceptance/`, `specs/183-graph-3d-cinematic/acceptance/`, `specs/184-graph-2d-renderer/acceptance/`, `specs/188-bpmn-editor-features/acceptance/`, `specs/191-bpmn-context-menu/acceptance/`, `specs/001-themes/acceptance/` | Moved frame manifests, checklists, evidence and screenshots (open visual-uplift rows unchanged) |
| `harness/bin/start-feature.js` | Records the owning spec association in the worktree git dir (`--spec` or name match) |
| `harness/lib/finishFeature.js` | Cost row into the owning spec's `cost.md`; refuses unassociated branches |
| `harness/bin/finish-feature.js`, `harness/bin/agent-cost.js` | `--spec` option and spec-cost recording |
| `harness/state/COSTS.md` | Retired; history stays in git | <!-- lint-docs-ignore -->
| `harness/state/HARNESS-FEEDBACK.md` | New append-only per-run friction record | <!-- lint-docs-ignore -->
| `harness/lib/validation.js`, `harness/config/validation.json` | Documentation tier selection and rule |
| `harness/lib/gate.js` | Tier-aware `stepsFor`/`tierFor` and tier recorded in the stamp |
| `harness/config/waves.json` | Empty queue; wrapper settings kept |
| `harness/lib/waveQueue.js`, `harness/lib/waveRunner.js` | Empty queue accepted; wave `--spec` passed to `start-feature` |
| `package.json` | `adr:new` and `test:harness` scripts |
| `skills-lock.json` | Pruned entries and stale `stop-slop` removed |
| `.opencode/skills/banner-design/`, `.opencode/skills/brand/`, `.opencode/skills/design/`, `.opencode/skills/design-system/`, `.opencode/skills/slides/`, `.opencode/skills/ui-styling/`, `.opencode/skills/ui-ux-pro-max/` | Pruned generic vendored skills | <!-- lint-docs-ignore -->
| `.agents/skills/flow-build/SKILL.md`, `.opencode/agents/flow-wave.md`, `.agents/skills/flow-ui/SKILL.md` | Finish-step friction row; spec acceptance paths |
| `specs/185-harness-specs-evals/spec.md`, `specs/188-bpmn-editor-features/spec.md` | Understanding backfilled |
| `harness/checks/baselines/spec-understanding-baseline.json` | Empty spec list after backfill |
| `harness/evals/README.md` | Transcript grading recorded as rejected |
| `harness/evals/tasks/*.json`, `harness/lib/agentEval.js` | ADR/acceptance path references and no-tmp defaults updated |
| `harness/githooks/pre-commit` | Echo matches where tests actually run |
| `AGENTS.md` | Links `harness/HARNESS.md`; scope table names acceptance and cost homes |
| `CONTRIBUTING.md` | Single ADR home sentence |
| `harness/HARNESS.md`, `harness/README.md` | Records, layout and lifecycle tables for the new homes; self-evaluation step |
| `harness/docs/WORKFLOW.md`, `harness/docs/TESTING.md` | ADR single home; cost mechanics; friction graduation; acceptance paths |
| `harness/state/STATE.md` | Next pruned of absorbed follow-ups |
| `specs/001-themes/`, `specs/181-visual-uplift/`, `specs/182-visual-uplift-phase-2/`, `specs/183-graph-3d-cinematic/`, `specs/184-graph-2d-renderer/`, `specs/185-harness-specs-evals/`, `specs/188-bpmn-editor-features/`, `specs/189-superpowers-factory/`, `specs/191-bpmn-context-menu/`, `specs/192-harness-audit-fixes/` | Historic prose and file-table path updates so references keep resolving |
| `src/__tests__/playwright/bpmn-panel.spec.ts`, `src/__tests__/playwright/editor-meta.spec.ts`, `src/__tests__/playwright/office-panel.spec.ts`, `src/__tests__/playwright/themes.spec.ts` | Acceptance screenshot capture paths point at the owning spec folders |
| `specs/193-harness-final-alignment/cost.md` | This run's cost row, written by `feature:finish` <!-- lint-docs-ignore --> |
| `harness/tests/adrCatalog.test.ts`, `harness/tests/lintDocs.test.ts`, `harness/tests/acceptance.test.ts`, `harness/tests/finishFeature.test.ts`, `harness/tests/factorySkills.test.ts`, `harness/tests/gate.test.ts`, `harness/tests/validation.test.ts`, `harness/tests/waveQueue.test.ts`, `harness/tests/startFeature.test.ts`, `harness/tests/waveRunner.test.ts` | Updated proof for every moved rule |
| `harness/tests/adrNew.test.ts` | New scaffold proof |
