# Implementation review — 2027-01-02

- **Base**: 4f2b488254836dc53eaf8d57cbfb2f31bfd30d38
- **Head**: 95fa0a33b7f9ecbd0f3706cb3c335cb8f1e759ef
- **Reviewer**: flow-reviewer
- **Model**: openrouter/~z-ai/glm-flash-latest
- **Verdict**: pass

Scope: full diff `4f2b4882...95fa0a33` (22 files) — reviewer agent permissions, flow-review/flow-build skills, flow-wave, WORKFLOW.md/HARNESS.md, `harness/lib/specs.js` scaffold, `harness/checks/lint-specs.js` advisories, `harness/bin/start-feature.js`, five harness Jest files, spec 282 artifacts, handoff + feedback fragments. Inspected: both agent files in full, lint-specs advisory block, session-start/sessionState feedback parsers, test diffs, spec artifacts; greps for stale assertions.

Findings:
- **Low** — `.opencode/agents/flow-reviewer.md:23` (and flow-spec-reviewer.md:23): the worktree allow glob `.opencode/worktrees/*/specs/*/review.md` assumes a single-segment worktree slug; a worktree name containing `/` would not match and the reviewer falls back to deny (fails safe, parent transcribes). Residual: feature names are slugged today. Resolution: none needed; noted risk.
- **Low** — `harness/checks/lint-specs.js:558-567`: the advisory fires for every non-Draft post-cutoff spec-kit spec, so ~14 already-finished specs (incl. 281) print notices permanently. Intended visibility (spec problem statement); non-failing exit confirmed at `:606-612`. Disposition: accepted noise.
- **Stale-surface check (FR-002 contract)**: no existing test still asserts old behaviour. `harness/tests/lintRatchetsDocs.test.ts:60-61` keeps the narrower `{checked, problems}` cast but only asserts `.problems` — the added `advisories` field is runtime-harmless. Historical specs 279/209 keep `specs/**/review.md` wording with `lint-docs-ignore` markers and are explicitly out of scope for rewriting. No test updates required.
- **Security/authority**: verified deny-all first, read/glob/grep + read-only git shell allows, and edit scoped to review artifacts only, now at both `specs/*/` and worktree paths; narrowing `specs/**/` → `specs/*/` is strictly tighter (artifacts live one level deep). Enforcement confirmed live: a non-git shell call from this session was permission-rejected, and this file's write is itself the FR-001 process evidence.

Tests: parent evidence — focused harness Jest (`factorySkills`, `harnessHygiene`, `lintSpecs`, `specNew`, `startFeature`) 69 passed; `npm run lint:specs` exit 0 with advisories. Reviewer shell permissions are git-read-only, so tests were not independently re-executed. AC-006 (`lint:all`, `check:review-model`, `gate`) and T007/T008 remain open by design — the gate remains the backstop.

Residual risk: glob semantics depend on opencode's `*` behaviour (plan.md:28 records it; the live spec-review and this write confirm artifact writes work from a worktree Location); gate pending on final HEAD.
