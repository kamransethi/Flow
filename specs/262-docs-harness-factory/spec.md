# Feature Specification: docs-harness-factory

**Spec**: `262-docs-harness-factory`
**Mockup**: `(manual)`
**Created**: 2026-12-30
**Status**: Implemented (2026-12-30)
**Workflow**: spec-kit
**Surfaces**: `docs/site/`, `README.md`, `skills/flow-markdown/SKILL.md`, `harness/HARNESS.md`, `AGENTS.md`
**Default state**: Documentation and bundled skill guidance updated in place; Page view, alert, OFK and surface behavior unchanged; launch held, no publish.
**Visual evidence**: none (no UI, documentation-only change)
**Distinct from**: prior feature-lane docs fragments by updating all landed Page, alert, OFK and surface changes together with the canonical software-factory section.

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

- **Goal**: bring the public docs, the bundled `flow-markdown` agent skill and the harness guide in line with the landed Page view, alert, OFK and surface-consistency work, and add one canonical software-factory section to `harness/HARNESS.md`.
- **Scope**: docs site writing, diagrams, AI and Obsidian comparison pages; README highlights; bundled `flow-markdown` skill page-break guidance and generated dogfood copy; `harness/HARNESS.md` software-factory section; one-line `AGENTS.md` pointer; spec 262 artifacts, feedback and handoff fragments.
- **Assumptions / exclusions**: documentation only, no product behavior change; neutral examples only, no employer or client names; no merge to `develop`, no publish/release/version bump, no reading or committing `CREDENTIALS.env`; `AGENTS.md` points to the canonical section instead of duplicating it.
- **Confirmed paraphrase**: update docs and agent-facing (MCP/skill) guidance for the landed Page/alert/OFK/surface changes, put the software-factory section in `harness/HARNESS.md` with only a pointer in `AGENTS.md`, work on branch `docs-harness-factory` from fresh `origin/develop`, run the required docs lint/gate levels, commit and push the branch without merging or publishing.

## Approaches considered

- **Option 1**: patch only the individual feature docs changed by the landing lanes. Rejected: leaves the OFK viewer shell, surface actions, README, agent skill and harness overview stale.
- **Option 2**: duplicate the harness model in `AGENTS.md` and the docs site. Rejected: two homes drift; `AGENTS.md` must stay a router.
- **Chosen**: update the docs site and README for all landed surfaces, add a short hand-written Page breaks section to the bundled skill (syncing the generated copy), and add `harness/HARNESS.md § The software factory` with an `AGENTS.md` pointer.

## Problem

The landed Page view (`\newpage`, shadowed cards, alert fill), OFK canvas/file viewer, and surface-consistency changes updated only minimal feature notes. Public pages still described `.ofk` as a split-pane editor, omitted the shared preview-first viewer and action patterns, README lacked Page view, the bundled Markdown skill did not teach `\newpage`, and the Obsidian guide carried stale command/LM tool counts. The software-factory model was spread across several files with no single canonical section.

## User scenarios

- As a writer, I read one Page view section that explains `\newpage`, shadowed cards, break removal with Backspace or Delete, alert containment and how to opt out.
- As a reader evaluating diagrams, I see the shared preview-first viewer for `.mmd`, `.ofk`, `.d2`, `.dot` and `.gv`, including **Edit source**, view picker, problems list, folded-only overflow menus and shared primary/danger actions.
- As an agent working from the bundled Markdown skill, I learn to use `\newpage` for pages and never `---`.
- As a maintainer, I read `harness/HARNESS.md § The software factory` for the canonical model, record homes and loop, while `AGENTS.md` stays a router.

## Requirements

- **FR-001**: Update `docs/site/02.writing/01.writing.md` for landed Page and alert changes: shadowed page cards, meta inside the first page, `\newpage` pages, Backspace/Delete break removal with Undo, toolbar overflow access, alert and review-comment containment inside page lines, and byte-restoring opt-out/on behavior.
- **FR-002**: Update `docs/site/03.diagrams/01.diagrams.md`, `docs/site/04.ai/01.ai.md`, `README.md` and `docs/site/08.guides/01.obsidian-alternative-vs-code.md` for landed OFK and surface changes: shared preview-first diagram file viewer (`.mmd`, `.ofk`, `.d2`, `.dot`, `.gv`), **Edit source**, OFK view picker and problems list, folded-only overflow menu, shared primary blue and danger red actions, linked versus inline **Apply to note**, Page view highlights and current command/LM tool counts; neutral examples only.
- **FR-003**: Update `skills/flow-markdown/SKILL.md` to teach `\newpage` page breaks and explicitly reject `---` for pages, update its description, regenerate `.opencode/skills/flow-markdown/SKILL.md` through the skill generator, keep the skill under its lightweight word budget and pass its focused Jest and generator checks.
- **FR-004**: Add a canonical `## The software factory` section to `harness/HARNESS.md` (with its section-index link) covering the local-runner model, record homes, end-to-end loop, parallel lanes, serial finishing, sync pointer and honest limits; in `AGENTS.md` add only a pointer to that section.
- **FR-005**: Complete lane artifacts and verification: spec 262 files, one feedback fragment and one handoff fragment, doc lints and docs build, the required documentation-tier gate on the final clean HEAD, commit and push branch `docs-harness-factory`; no merge, publish, version bump or credential/env access.

## Clarifications

- None; the lane brief fixes scope, branch and no-merge/no-publish boundary.

## Acceptance criteria

- **AC-001** (Journey, FR-001): `docs/site/02.writing/01.writing.md` contains the Page view and alert updates, and `npm run lint:docs` passes.
- **AC-002** (FR-002): `docs/site/03.diagrams/01.diagrams.md`, `docs/site/04.ai/01.ai.md`, `README.md` and `docs/site/08.guides/01.obsidian-alternative-vs-code.md` describe the shared preview-first viewer, folded-only overflow, shared actions, linked/inline Apply, the bundled skill's Page view guidance and current counts, with no employer or client examples; `npm run docs:build` passes.
- **AC-003** (FR-003): `skills/flow-markdown/SKILL.md` has the Page breaks section and updated description, `.opencode/skills/flow-markdown/SKILL.md` is synced by `npm run generate:skills`, `node harness/gen/generate-skills.js --check` passes, and focused Jest `flowMarkdownSkill.test.ts` plus `skillSections.test.ts` pass.
- **AC-004** (FR-004): `harness/HARNESS.md` contains `## The software factory` and its index link, `AGENTS.md` contains only the pointer sentence to that section, and `npm run lint:docs` resolves it.
- **AC-005** (FR-005): spec 262 tasks are checked, feedback and handoff fragments exist, `npm run gate` passes on the final clean HEAD with the documentation tier stamp, branch `docs-harness-factory` is pushed, and nothing is merged, published or read from credential files.

## Out of scope

- Merging to `develop`, publishing/releasing, version bumps, docs deploy or screenshot recapture.
- Product source, tests, settings or behavior changes under `src/` or `scripts/`.
- Rewriting earlier feature specs or CHANGELOG entries.

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?` — documentation-only change; documentation tier lints plus focused skill checks and docs build.
- Proof: `npm run lint:docs` (AC-001, AC-004); `npm run docs:build` (AC-002); `node harness/gen/generate-skills.js --check` and focused Jest `src/__tests__/services/markdownSyntax/flowMarkdownSkill.test.ts` + `skillSections.test.ts` (AC-003); `npm run gate` documentation tier on the final clean HEAD (AC-005).
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `docs/site/02.writing/01.writing.md` | Page view, break removal and alert/comment containment docs |
| `docs/site/03.diagrams/01.diagrams.md` | Shared preview-first viewer, OFK viewer and surface-action docs |
| `docs/site/04.ai/01.ai.md` | Bundled Markdown skill coverage note |
| `docs/site/08.guides/01.obsidian-alternative-vs-code.md` | Current command/tool counts and Page view mention |
| `README.md` | Page view, OFK viewer and shared action highlights |
| `skills/flow-markdown/SKILL.md` | Canonical bundled skill with Page breaks guidance |
| `.opencode/skills/flow-markdown/SKILL.md` | Generated dogfood copy of the skill |
| `harness/HARNESS.md` | Canonical software-factory section and section index |
| `AGENTS.md` | Pointer to `harness/HARNESS.md § The software factory` only |
| `harness/state/feedback/2026-12-30-docs-harness-factory.md` | One feedback row |
| `harness/state/handoffs/2026-12-30-docs-harness-factory.md` | Session handoff fragment |
| `specs/262-docs-harness-factory/{spec,plan,tasks,checklist}.md` | Spec artifacts |
