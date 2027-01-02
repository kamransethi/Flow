# 2027-01-01 - unified diagram experience (spec 276, phases 1-2)

Started spec 276 implementation on branch `unified-diagram-experience` (base `origin/develop` `b6e9382b`). Phase 1 (registry v2, generator, legacy removal, adapter contract) and Phase 2 (card cues, open router, canvas external-only inserts, canvas save chrome) are committed and pushed at `9ab46000`; the branch is not yet reviewed, gated or finished.

## Done

- Spec review fixes landed on `develop` (`b6e9382b`): LM tool name `flow_diagram_syntax` in specs 276 and 233, complete Surfaces list, explicit draw.io no-CLI/no-export disposition, `spec-review.md` recorded.
- Phase 1 (T001-T005): `src/shared/diagramFormats.json` schema v2 (aliases, engine, interaction, embed, viewer, save, export, agent, card metadata, docs); `ofk-canvas` `.openflow.json` row; `drawing` consolidated as an Excalidraw alias; draw.io external-only `.drawio.svg` with no CLI/export; generator in `scripts/lib/diagramRegistry.js` emits typed registry, capability maps, generic `flow.diagram` contribution, legacy option aliases, docs table and source scan; removed `DiagramViewerKind`, `EDITABLE_KINDS`, `KINDS`, `diagramFileEditorFormats`; generic `flow.diagram` provider with `flow.cliDiagram`/`flow.ofk` aliases; adapter contract in `src/shared/diagramAdapter.ts` with Mermaid/OFK/Excalidraw adapters and host-twin adapters; generator tests for PlantUML/Vega-Lite/collisions.
- Phase 2 (T006-T009): shared card header helper (`diagramCardHeader.ts`) with registry label, inline chip + fence tooltip, external filename chip, legacy inline canvas cue and Move to file; text diagram cards carry the header; drawio renderer and legacy inline `drawio` rendering; registry-driven open router (`diagramOpenRouter.ts`) with table-driven test; new Excalidraw/drawio inserts create external linked-content blocks (no inline canvas fence); Excalidraw file mode Save button, dirty tag and Cmd/Ctrl+S; OFK canvas injected top bar Save button, dirty indicator and Cmd/Ctrl+S; legacy `drawing`/`drawio` inline fences open Move to file instead of editing.

## Decisions

- Keep `card.nodeType`/`linkedFormat`/`output`/`previewSvgSelector`/`externalPreview` in a v2 `card` block; runtime `DiagramFenceDescriptor` is derived from it so existing renderers keep working.
- `drawio` has no CLI descriptor and no Flow export path; doctor no longer checks a draw.io CLI.
- `flow.diagram` is the generic text editor; `flow.cliDiagram` and `flow.ofk` stay registered aliases (activation events retained).
- Modeler rows set `viewer.open: false` per FR-001 (BPMN/DMN no longer open the source viewer tab).
- Excalidraw and OFK canvas share the explicit save model but OFK's top bar is injected HTML around the external canvas bundle, not a shared component yet.

## Next

- Phase 3 T010-T014: shared text-diagram workbench (fold the viewer and file-editor shells, pan/zoom/minimap tests first), host fence apply for all text formats independent of the note webview, host direct file write with revision conflict, Open source in VS Code beside with live sync, registry-driven missing-CLI UI and line diagnostics.
- Phase 4 T015-T018: export/agent capability flags, editor association/command migration, modeler verification, accessibility.
- Phase 5 T019-T020: Jest + Playwright/E2E journeys and acceptance screenshots.
- Before gate: run `npm run acceptance:verify` for affected checklists (`specs/188-bpmn-editor-features`, `specs/201-dmn-form-panels`, `specs/215-usability-fixes`), run `flow-review` (`src/shared/`, `harness/`, `.opencode` unchanged so review still required by `src/shared/`), record `review.md`, then `xvfb-run -a npm run gate` and `npm run feature:finish`.

## Checks run

- `npm run typecheck`, `npm run lint`, `npm run lint:arch`, `npm run lint:css`, `npm run lint:message-contracts`, `npm run lint:diagram-registry`: pass on this HEAD before the final handoff commit.
- Focused Jest: `diagramRegistry`, `diagramFences`, `diagramAdapter`, `diagramOpenRouter`, `diagramCliFileEditor`, `ofkFileEditor`, `diagramInsertCommands`, `slashRangeContract`, `openflowCanvasBridge`, `linkNavigation`, `diagramViewerHandler`, `reactPanelShell`, `diagramCustomEditors`, `openflowCanvasHandler`, `diagramCli`, `doctorReport`: pass.
- `npm run lint:acceptance`: fails on changed production-surface hashes for specs 188, 201 and 215; re-verify before the gate.
- Full `npm run gate` and `flow-review` have not been run yet.
