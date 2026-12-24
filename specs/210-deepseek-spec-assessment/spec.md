# Feature Specification: deepseek-spec-assessment

**Spec**: `210-deepseek-spec-assessment`
**Mockup**: `(manual)`
**Created**: 2026-12-22
**Status**: Implemented (2026-12-22)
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

- **Goal**: add an evidence-based, assessment-first stage to the Flow harness that runs before a non-trivial spec is written, using GitHub Spec Kit's upstream `assess` extension as-is and bounded DeepSeek subagents for concept prototyping and viability checks.
- **Scope**: adopt the upstream `assess` extension unchanged; add a thin Flow-owned `flow-assess` skill that orchestrates its five stages and dispatches DeepSeek subagents when prototyping helps; move the repository's development-workflow skills to `.agents/skills/` so other coding agents can reuse them; record the decision in ADR 0035.
- **Assumptions / exclusions**: no bespoke assessment engine; no Superpowers; no application-code changes; no change to the existing `specs/<NNN>-<name>/` lifecycle; DeepSeek is available as an OpenCode subagent model; `.agents/skills/` is a supported cross-agent location.
- **Confirmed paraphrase**: the owner confirmed that Flow is already GitHub Spec Kit-based, wants to use the upstream `assess` workflow as-is with only small adjustments, and wants the shared Flow skills placed where other agents such as VS Code and Antigravity can use them.

## Approaches considered

- **Option 1 — Build a bespoke in-repo assessor**: write a Flow-specific skill that reimplements intake, research, shape and decide.
- **Option 2 — Install Superpowers brainstorming**: adopt the upstream Superpowers skill for pre-spec ideation.
- **Option 3 — Use GitHub Spec Kit `assess` as-is**: keep the existing Spec Kit shape and add only a thin orchestration skill plus portable skill placement.
- **Chosen**: **Option 3**. The repository already follows GitHub Spec Kit, the upstream extension provides exactly the missing pre-spec assessment loop, and it avoids a second framework.

## Problem

Flow's current spec lifecycle starts from a conversation and a manually written Understanding section. It does not require an evidence-backed assessment stage that researches alternatives, shapes competing concepts, proves viability with bounded prototypes, and records a `go / needs-clarification / kill` decision before the spec is written. Development skills also live only under `.opencode/skills/`, which keeps other coding agents from reusing the same workflow.

## User scenarios

- As the owner, I submit a rough idea and the agent first runs the GitHub Spec Kit assessment stages, using DeepSeek subagents to prototype and compare viable concepts, and only then writes the feature spec.
- As a later agent, I can read the assessment artifacts under `.specify/assessments/<slug>/` and the linked feature spec to understand why the chosen approach won.
- As a coding agent in VS Code or Antigravity, I can discover and run the same Flow development skills because they live in `.agents/skills/`.

## Requirements

- **FR-001**: The repository shall use GitHub Spec Kit's upstream `assess` extension as-is for the pre-spec assessment stages (`intake → research → define → shape → decide`).
- **FR-002**: A Flow-owned `flow-assess` skill shall orchestrate the upstream assessment stages and may dispatch bounded DeepSeek subagents to prototype competing concepts and gather viability evidence during research and shape.
- **FR-003**: Assessment artifacts shall live under `.specify/assessments/<slug>/` as pre-feature records, while feature specs, plans, tasks and acceptance evidence remain under `specs/<NNN>-<name>/`.
- **FR-004**: The repository's development-workflow skills (`flow-build`, `flow-debug`, `flow-docs`, `flow-release`, `flow-review`, `flow-ui`) shall move from `.opencode/skills/` to `.agents/skills/`, and `AGENTS.md` plus the harness documentation shall point to the new home. The dogfood copies of the bundled product skills (`flow-markdown`, `flow-presentation`) stay under `.opencode/skills/` because the extension's skill installer writes there.
- **FR-005**: The OpenCode-only `flow-wave` runner shall remain in `.opencode/agents/` and shall not be treated as a portable skill.
- **FR-006**: The repository ignore rules shall make `.specify/` discoverable to coding agents by adding `!.specify/` and `!.specify/**` to `.ignore`.
- **FR-007**: ADR 0035 shall record the decision, its enforcement limits and the rejected alternatives, and the generated ADR catalog shall stay current.
- **FR-008**: No application code under `src/`, no product skill under `skills/`, and no gate or release process shall change in this feature.

## Clarifications

- **Assessment is pre-spec, not a second spec home.** It records evidence and a decision; the resulting feature still goes through `spec:new`, `plan.md`, `tasks.md` and the existing gate.
- **DeepSeek subagents are bounded.** They follow the existing token-budget rules: tight briefs, no nested fan-out, and short report-backs.
- **Portability is for development skills only.** Product skills shipped inside the extension stay in `skills/`.

## Acceptance criteria

- **AC-001** (FR-001): GitHub Spec Kit's `assess` extension is installed and its five stage commands run without local modification.
- **AC-002** (FR-002): a `flow-assess` skill exists under `.agents/skills/` and instructs the agent to run the upstream stages and use bounded DeepSeek subagents for prototyping.
- **AC-003** (FR-003, FR-006): a smoke assessment produces artifacts only under `.specify/assessments/<slug>/`, and `.ignore` contains the two required `.specify` exceptions.
- **AC-004** (FR-004, FR-005): the shared Flow development skills resolve from `.agents/skills/`, while `flow-wave` remains under `.opencode/agents/`.
- **AC-005** (FR-007): ADR 0035 is active, linked from the generated index/catalog, and the catalog check passes.
- **AC-006** (FR-008): no file under `src/` or `skills/` changes, and the documentation-tier gate is green.

## Out of scope

- Building a bespoke assessment engine.
- Installing or tracking Superpowers.
- Changing application code, product skills, the feature gate, the release process or CI.
- Replacing the existing `specs/<NNN>-<name>/` lifecycle.
- Hard-coding a single DeepSeek model id into product configuration.

## Testing

- Layer: harness documentation and agent-skill checks; no product runtime is involved.
- AC-001: run `specify extension add assess` and a smoke assessment through the five stages.
- AC-002: confirm `.agents/skills/flow-assess/SKILL.md` is discoverable and its paths resolve under `lint:docs`.
- AC-003: run a smoke assessment and inspect the artifact path; verify `.ignore` contains the two exceptions.
- AC-004: confirm the moved skills load from `.agents/skills/` and `flow-wave` remains under `.opencode/agents/`.
- AC-005: run `npm run generate:adr-catalog -- --check`.
- AC-006: run `npm run lint:docs`, `npm run lint:specs`, `npm run test:harness`, then `npm run gate` on the documentation tier.

## Files

| File | Role |
| --- | --- |
| `specs/210-deepseek-spec-assessment/spec.md` | This specification |
| `specs/210-deepseek-spec-assessment/plan.md` | Implementation plan |
| `specs/210-deepseek-spec-assessment/tasks.md` | Traceable task list |
| `specs/210-deepseek-spec-assessment/checklist.md` | Requirements quality checklist |
| `docs/adr/0035-assess-first-spec-writing.md` | Decision record for assess-first spec writing |
| `.agents/skills/flow-assess/SKILL.md` | New assessment orchestration skill |
| `.agents/skills/flow-{build,debug,docs,release,review,ui}/SKILL.md` | Moved development-workflow skills |
| `.opencode/skills/flow-{markdown,presentation}/SKILL.md` | Unchanged dogfood copies of the bundled product skills |
| `.opencode/agents/flow-wave.md` | Unchanged OpenCode-only wave runner |
| `.ignore` | `.specify` discoverability exceptions |
| `.vscodeignore` | Excludes `.agents/`, `.specify/` and `.ignore` from the packaged VSIX |
| `.specify/` | Upstream GitHub Spec Kit 1.5.1 integration, `assess` extension and project constitution |
| `THIRD_PARTY_LICENSES.md` | GitHub Spec Kit MIT attribution |
| `AGENTS.md` | Updated skill and assessment pointers |
| `harness/docs/WORKFLOW.md` | Updated lifecycle and skill-home guidance |
