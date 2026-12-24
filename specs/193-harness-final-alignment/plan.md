# Implementation Plan: harness-final-alignment

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-21

## Approach

One feature run through the normal lifecycle (`npm run feature:start -- harness-final-alignment`), implemented in four ordered groups so every path sweep lands with the move that caused it:

1. **One ADR home** — move the five `harness/docs/adr/` records into `docs/adr/`, delete the folder and its README, regenerate the catalog inside the ADR home (`harness/lib/adrCatalog.js` already centralizes `ADR_DIRS` and `CATALOG_FILE`, so the sweep is two constants plus the generator's paths), sweep every live reference (`harness/checks/lint-docs.js` ADR path resolution, `harness/evals/tasks/adr-for-decision.json`, `CONTRIBUTING.md`, `harness/HARNESS.md`, `harness/README.md`, `harness/docs/WORKFLOW.md`, historic spec prose), write ADR 0029 amending 0019, then add the new `adr:new` entry point in `harness/bin/` reusing `collectAdrs` for the next free id, mirroring `harness/bin/spec-new.js` and `harness/lib/specs.js`. <!-- lint-docs-ignore -->
2. **Features own everything** — `git mv` each feature's acceptance files and screenshot folder into the owning spec's acceptance subfolder, then update the path math once in `harness/lib/acceptance.js` (both `mockup:new` and `acceptance:verify` call into it) and `harness/checks/lint-acceptance.js`; extend `harness/bin/start-feature.js` to record the owning spec in the worktree's git directory beside the gate stamp (inferred from a matching `specs/<NNN>-<name>/` folder, overridable with an explicit argument), and `harness/lib/finishFeature.js` to append the run's cost row to that spec's cost file after the merge — keeping the post-merge append ordering from spec 192 — refusing unassociated branches; retire `harness/state/COSTS.md`; pass the wave manifest's spec through `wave:next` so waves record cost the same way. Add the new append-only feedback file under `harness/state/` and the finish step in `.agents/skills/flow-build/SKILL.md` and `.opencode/agents/flow-wave.md`. <!-- lint-docs-ignore -->
3. **Cheap local runners** — extend `harness/lib/validation.js` with a documentation tier selected when every changed file is Markdown or a spec/mockup artifact (rule in `harness/config/validation.json`), running the documentation lints and the harness Jest suite only, stamping the tier; amend ADR 0022; empty `harness/config/waves.json` to wrapper settings only.
4. **Debt closure and router truth** — prune the seven vendored skills and reconcile `skills-lock.json` (including stale `stop-slop`); backfill Understanding in specs 185 and 188 and empty the baseline; record the transcript-grading rejection in `harness/evals/README.md`; link `harness/HARNESS.md` from `AGENTS.md`, fix the `harness/githooks/pre-commit` echo, rewrite the records/layout tables in `harness/HARNESS.md` and `harness/README.md`, prune `harness/state/STATE.md` Next.

Reuse over new code: the catalog generator and lint already validate front matter and staleness; `spec-new.js` is the pattern for the ADR scaffold; `finishFeature.js` already owns post-merge appends; `validation.js` already owns path-based level selection. No new dependency, no new directory layer.

## Architecture and contracts

- No application code, message types, persistence or webview surfaces are touched.
- Harness contracts change in three places, each with its test updated in the same change: the ADR catalog contract (one directory, one catalog path — `harness/tests/adrCatalog.test.ts`), the acceptance artifact contract (paths under each owning spec's acceptance folder — `harness/tests/acceptance.test.ts`), and the finish contract (cost rows into the owning spec — `harness/tests/finishFeature.test.ts`).
- `harness/config/validation.json` gains a tier concept next to the existing `add` rules; the gate stamp records which tier ran, so `feature:finish` keeps trusting stamps exactly as today.
- The worktree→spec association file lives in the worktree's own git directory beside the gate stamp, so it never merges, never conflicts, and dies with the worktree.

## Files and layers

- All changes are Layer 1 (harness Jest, `harness/docs/TESTING.md § Layer 1 — Jest unit tests`) plus the live-tree lints (`lint:docs`, `lint:specs`, `lint:acceptance`, `lint:evals`, `lint:adr-catalog`, `lint:all`).
- Scripts and libs: `harness/lib/adrCatalog.js`, `harness/gen/generate-adr-catalog.js`, the new `adr:new` entry point in `harness/bin/`, `harness/lib/acceptance.js`, `harness/checks/lint-acceptance.js`, `harness/bin/start-feature.js`, `harness/lib/finishFeature.js`, `harness/lib/validation.js`, `harness/checks/lint-docs.js`.
- Config and state: `harness/config/validation.json`, `harness/config/waves.json`, `harness/state/COSTS.md` (retired), `harness/state/STATE.md`, the new feedback file under `harness/state/`, `skills-lock.json`. <!-- lint-docs-ignore -->
- Docs and routers: `AGENTS.md`, `CONTRIBUTING.md`, `harness/HARNESS.md`, `harness/README.md`, `harness/docs/WORKFLOW.md`, `harness/docs/ACCEPTANCE.md`, `docs/adr/README.md`, `.agents/skills/flow-build/SKILL.md`, `.opencode/agents/flow-wave.md`, `harness/githooks/pre-commit`, `harness/evals/README.md`.
- Moved trees: five ADR files from `harness/docs/adr/`; seven features' acceptance files into their spec folders; seven vendored skill folders deleted. <!-- lint-docs-ignore -->
- Tests: the nine updated harness test files listed in the spec's Files table plus the new scaffold test in `harness/tests/`.

## Risks and out of scope

- **Moved-path sweep misses a reference** → `lint:docs` fails loudly; the mitigation is that the lint is exactly the check that catches it, and AC-001 adds a tracked-file search for the old ADR path.
- **Acceptance evidence hashes** record production-surface files, which do not move; only the artifact locations change, and `harness/tests/acceptance.test.ts` drift fixtures prove the lint still catches stale evidence after the move.
- **Two branches finishing the same spec** could conflict on one spec-local cost file — accepted: a spec is owned by one branch at a time, and the conflict, unlike the old shared `COSTS.md`, is visible in the owning spec.
- **Docs tier misclassification** — the tier applies only when every changed file is documentation; any code file keeps the full always levels, so a misclassified change under-gates only Markdown.
- **Cost history** is not migrated from `harness/state/COSTS.md`; the ledger remains queryable in git history and the aggregate becomes a search over the per-spec cost files (owner-confirmed). <!-- lint-docs-ignore -->
- **Out of scope**: CI runners; the 337 open visual-uplift acceptance items (owner's separate UX assessment); `src/` changes; the active unrelated worktrees; CHANGELOG drafting.
