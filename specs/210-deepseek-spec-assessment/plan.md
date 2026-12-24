# Implementation Plan: deepseek-spec-assessment

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-22

## Approach

Use GitHub Spec Kit's upstream `assess` extension as-is, and add only a thin Flow-owned orchestration skill plus a portable skills home.

1. Initialize GitHub Spec Kit in this repository with the generic integration, writing the generated skills to `.agents/skills/` so OpenCode, VS Code agents, Antigravity and other coding agents can discover them.
2. Install the upstream `assess` extension unchanged.
3. Add `.agents/skills/flow-assess/SKILL.md` as the only Flow-authored orchestration layer:
   - run `intake → research → define → shape → decide`;
   - during `research` and `shape`, optionally dispatch bounded DeepSeek subagents to prototype two or three competing concepts and report viability evidence;
   - on a `go` verdict, hand the decision summary to the existing `spec:new` lifecycle;
   - on `needs-clarification` or `kill`, stop and record why instead of writing a spec.
4. Move the six development-workflow skills to `.agents/skills/`:
   - `flow-build`
   - `flow-debug`
   - `flow-docs`
   - `flow-release`
   - `flow-review`
   - `flow-ui`
5. Leave the two dogfood copies of the bundled product skills (`flow-markdown`, `flow-presentation`) under `.opencode/skills/`, because the extension's skill installer writes there and those copies are generated, not hand-authored workflow guidance.
6. Update `AGENTS.md`, `harness/HARNESS.md`, `harness/README.md`, `harness/docs/WORKFLOW.md` and `harness/checks/lint-docs.js` so the guidance and the path scanner know the new `.agents/skills/` home.
7. Add `.ignore` exceptions for `.specify/` so the assessment artifacts are discoverable by coding agents.
8. Record the decision in ADR 0035 and refresh the generated ADR index/catalog.

## Architecture and contracts

- **No application runtime change.** Nothing under `src/` or `skills/` changes.
- **No new bespoke assessment engine.** GitHub Spec Kit `assess` is used exactly as upstream provides it.
- **One new Flow-owned skill.** `flow-assess` is documentation-only orchestration; it calls the upstream stages and uses the existing OpenCode `subagent` mechanism with a DeepSeek model for bounded prototypes.
- **One new record home.** `.specify/assessments/<slug>/` holds pre-feature assessment artifacts; `specs/<NNN>-<name>/` remains the only home for feature specs, plans, tasks, acceptance evidence and cost.
- **One portable skills home.** `.agents/skills/` holds the repository's development-workflow skills; `.opencode/agents/flow-wave.md` remains the OpenCode-only unattended runner.

## Files and layers

| Area | Change |
| --- | --- |
| `.agents/skills/flow-assess/SKILL.md` | New orchestration skill for the upstream assess stages and DeepSeek prototyping |
| `.agents/skills/flow-build/`, `flow-debug/`, `flow-docs/`, `flow-release/`, `flow-review/`, `flow-ui/` | Moved from `.opencode/skills/` |
| `.opencode/skills/flow-markdown/`, `.opencode/skills/flow-presentation/` | Unchanged dogfood copies of bundled product skills |
| `.opencode/agents/flow-wave.md` | Unchanged OpenCode-only wave runner |
| `.ignore` | Add `!.specify/` and `!.specify/**` |
| `.vscodeignore`, `THIRD_PARTY_LICENSES.md` | Keep development tooling out of the VSIX and record the upstream MIT attribution |
| `.specify/` | Upstream GitHub Spec Kit integration, `assess` extension and Flow constitution |
| `AGENTS.md`, `harness/HARNESS.md`, `harness/README.md`, `harness/docs/WORKFLOW.md` | Point development-workflow skills at `.agents/skills/`; document the assess-first stage |
| `harness/checks/lint-docs.js` | Scan `.agents/skills/` in addition to `.opencode/skills/` |
| `harness/tests/lintDocs.test.ts`, `factorySkills.test.ts` | Update path fixtures and skill-home assertions |
| `docs/adr/0035-assess-first-spec-writing.md` | Decision record |
| `docs/adr/README.md`, `docs/adr/adr-catalog.tsv` | Generated ADR index/catalog refresh |

## Risks and out of scope

- **Risk:** moving the development-workflow skills changes many path references.
  - Mitigation: update `AGENTS.md`, the harness docs, `lint-docs.js` and its tests in the same change, then run `lint:docs`.
- **Risk:** `.specify/` is hidden and could be missed by agent file discovery.
  - Mitigation: add the two `.ignore` exceptions and verify with a smoke assessment.
- **Risk:** DeepSeek subagents could expand scope or cost.
  - Mitigation: the `flow-assess` skill enforces the existing token-budget rules — tight briefs, no nested fan-out, short reports, and at most a few bounded prototype subagents.
- **Out of scope:** application code, product skills, the feature gate, the release process, CI, Superpowers, and any bespoke assessment engine.
