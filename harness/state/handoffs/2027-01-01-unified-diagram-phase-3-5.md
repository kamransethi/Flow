# 2027-01-01 - unified diagram experience (spec 276, phases 3-5)

Finished spec 276 phases 3-5 on branch `unified-diagram-experience` (base `origin/develop` merged at `c0c28418`; phases 1-2 were at `9ab46000`). Full gate green; `flow-review` pass recorded in `specs/276-unified-diagram-experience/review.md`.

## Done

- Phase 3 (T010-T014): shared text-diagram workbench in `src/webview/text-diagram-workbench/` (pan/zoom/minimap, resizable split source pane, live preview, line problems, save bar, dirty/saved/conflict `aria-live`, close guard + Escape, Cmd/Ctrl+S, Open source in VS Code) used by inline viewer and linked file editors; host fence apply via `applyFenceContent` with alias/opener preservation and conflict stop; host direct linked-file save with revision conflict in `diagramFileDocumentSync.ts`; linked `.mmd` cards route straight to the workbench (one tab); registry-driven missing-CLI UI + diagnostics.
- Phase 4 (T015-T018): export/agent routing via registry capability flags (`diagramRenderer.ts`, `documentExport.ts`, `languageModelTools.ts`, `cliDiagramChecks.ts`, `queries/diagrams.ts`); generic `flow.diagram` view type with `flow.cliDiagram`/`flow.ofk` alias registrations; modelers keep full-screen open + Apply to note; keyboard/focus/live-region accessibility on workbench and canvas chrome.
- Phase 5 (T019-T020): Jest tests for workbench/host save/conflict/card cues/capability flags/source scan; Playwright workbench specs upgraded; E2E `45-unified-diagram.spec.ts` journeys with acceptance screenshots under `specs/276-unified-diagram-experience/acceptance/`.
- Fixed review findings: `.drawio.svg` link clicks now use the shared router (`openDiagramFile` + `openDrawioExternal`); clarified PlantUML/Vega-Lite row scope in spec Clarifications/AC-013; updated standalone canvas E2E to assert primary Save.
- Refreshed acceptance evidence for specs 001, 188, 201, 215 after production-surface changes; recorded fresh spec reviews for 275, 276, 278, 279 on develop (`7294e516`).

## Decisions

- Shared workbench entrypoints keep the old bundle/output names (`diagram-viewer`, `cli-diagram-panel`, `ofk-file-editor`) as thin adapters over one shared implementation; CSS lives in `text-diagram-workbench/workbench.css`.
- Explicit save model: inline Apply uses `applyFenceContent` (WorkspaceEdit, note dirty); linked files write through the TextDocument with SHA-256 revision conflict check and dirty/saved workbench state.
- Vega-Lite/PlantUML live registry rows land with their engines (Vega-Lite owned by spec 233); generator tests prove CLI/side-bundle rows need no per-format code.
- Low findings dispositioned in review: native-editor debounce race residual, optional save `.catch`, mermaid syntax flag false.

## Checks run

- `npm test`: 916 suites / 10,037 tests pass.
- `lint:all` (incl. docs/specs/acceptance/dead-code/cycles), `lint:review`, `test:playwright:smoke`, `test:e2e:smoke`, `test:visual`: pass in full `npm run gate` at branch HEAD before finish.
- `flow-review`: `flow-reviewer` / `openrouter/~z-ai/glm-flash-latest`, verdict pass at Head `1587e5da`; later commits docs/handoff/spec-only.

## Notes

- Main checkout had pre-existing fresh spec-review artifacts committed on develop as `7294e516`; an unrelated untracked `.specify/assessments/intel-ctrl-harness/` appeared in main checkout at 21:45 from another session and was left untouched.
- Spec 276 tasks T001-T020 checked; spec Status Implemented; Visual evidence screenshots tracked under the acceptance folder.
