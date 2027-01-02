- **Spec**: specs/276-unified-diagram-experience
- **Verdict**: needs-changes
- **Reviewer**: flow-spec-reviewer
- **Model**: openrouter/~z-ai/glm-flash-latest

## Findings

1. **Medium — wrong LM tool name throughout the spec.** FR-018, AC-013, the user scenario, plan and tasks name `flow_get_diagram_syntax` (spec.md:62, spec.md:83, spec.md:114; tasks.md:30; plan.md:38), but the registered LM tool is `flow_diagram_syntax` (package.json:903; src/features/llm/languageModelTools.ts:484; docs/site/04.ai/02.agent-tools-and-cli.md:76). `flow_get_diagram_syntax` is a deleted name — it appears in `DELETED_LM` in src/__tests__/shared/toolRegistryParity.test.ts:139, and `lint:lm-tools`/tool-catalog parity would fail if a spec-named tool were implemented as written. Note spec 233 repeats the same wrong name (specs/233-vega-lite/spec.md:82), so the error is inherited; fix it here and flag 233.

2. **Low — Surfaces line omits touched export/agent files.** spec.md:8 lists 16 files but not `src/features/documentExport.ts` or `src/features/llm/`, which FR-018/AC-013 make touched files and plan.md:73 names. The generated `src/shared/diagramRegistry.generated.ts` and `src/shared/diagramFormats.ts` are in the spec's Files table (spec.md:141-142) but also missing from Surfaces. Align the Surfaces line with the Files table.

3. **Low — draw.io CLI/export disposition unstated in v2.** The current `drawio` row carries a CLI descriptor used for export/render (src/shared/diagramFormats.json:158-174). FR-003 converts draw.io to `interaction: external`, but no FR says whether the CLI descriptor and `.drawio.svg` export survive the v2 migration. FR-018 says export reads capabilities from the registry, so a silent drop would regress existing export. State it explicitly (keep the CLI block for export, or declare export out of scope for draw.io).

## Verified (no findings)

- All named files/symbols exist: registry, generator, fences, LinkedContentNode, rendererCard, textDiagramCard, both viewer panels, editors, fence apply, file sync, fileHandlers, documentExport, `src/features/llm/`, `samples/diagrams/` (4 inline samples: mermaid, ofk, d2, dot).
- Problem claims are true: schema v1; `drawing`/`excalidraw` duplicate rows with no `.openflow.json`; legacy symbols `DiagramViewerKind` (diagramViewerPayloads.ts:15), `EDITABLE_KINDS` (diagramViewerPanel.ts:58), `KINDS` (diagramViewerHandler.ts:20), `diagramFileEditorFormats` (diagramFormats.ts:58); view types `flow.cliDiagram`/`flow.ofk`/`flow.drawing`/`flow.openflowCanvas` in package.json; card shows filename only for external mode (LinkedContentNode.ts); linked-file viewer shows "Open editor", inline shows "Edit source"/"Apply to note" (diagramViewerApp.ts:652-661); file-editor has Edit-source textarea with no Save (mountDiagramFileViewer.ts); `playwright.e2e.config.ts` retries 0 / workers 1; `lint:diagram-registry` is in `lint:all`; `lint:test-waits` exists.
- Traceability: every FR-001..FR-020 has ≥1 AC a check verifies; every AC-001..AC-015 maps to ≥1 task; every task maps to FRs/ACs. Plan names test layers per file group. Flow spec format present (Surfaces, Default state, Visual evidence with `none (...)` + why, Distinct from, Journey ACs marked, Workflow spec-kit, Draft status consistent with unchecked tasks). Mockup `(manual)` waived with rationale matching checklist item 4. No contradictions found between spec, plan, tasks and checklist.
- The "inline apply depends on a live note webview" claim is fair: `applyFenceContent` (host-side, webview-independent per its doc comment) is used today only by modeler/excalidraw handlers (modelerPanel.ts:167, excalidrawHandler.ts:132); text-diagram inline apply does not go through it yet — T011's "extend" framing matches reality.

## Residual risk

- The tool-name error also exists in spec 233 and possibly other specs/agent docs that copy it; fixing 276 alone leaves cross-spec drift that `lint:docs` may or may not catch.
- AC-013's "no per-format branches" for export/agent is a negative assertion — its source-scan/test shape is left to implementation; scope it in T015 to avoid an unenforceable check.
- Router "per-format branch" detection in `lint:diagram-registry` (FR-002) is heuristic by nature; false positives/negatives are possible — the table-driven router test (AC-007) is the real guard.
