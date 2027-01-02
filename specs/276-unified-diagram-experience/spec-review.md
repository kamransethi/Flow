- **Spec**: specs/276-unified-diagram-experience
- **Verdict**: needs-changes
- **Reviewer**: flow-spec-reviewer
- **Model**: openrouter/~z-ai/glm-flash-latest

Fresh pass against develop HEAD b6e9382b; prior review's findings 1 (tool name) and 3 (draw.io CLI/export disposition) are fixed in the current spec text. A worktree with uncommitted implementation was excluded per instructions.

## Findings

1. **Medium — Vega-Lite row ownership is double-claimed; AC-013 is unverifiable as written.** spec.md:30 says "Vega-Lite engine implementation remains owned by spec 233; this spec owns the registry/adapter contract", but spec.md:98 says "this spec provides the registry row and adapter contract it consumes", and spec 233's FR-001 (specs/233-vega-lite/spec.md:74) also claims the row — with a dedicated `flow.vegaLite` custom editor that contradicts 276's one-generic-`flow.diagram` rule for text rows (spec.md:66, 93). Meanwhile FR-013 (spec.md:78) and AC-013 (spec.md:114, echoed in T005, T011) require Vega-Lite inline apply and agent capability to be proven "including new Vega-Lite and PlantUML rows". If 233 (still Draft) owns the production row, AC-013 cannot pass this spec's gate as written; if 276 owns it, say so and state that 233's `flow.vegaLite` contribution and schema-v1 row are superseded. Pick one owner and one landing order.

2. **Low — legacy-symbol source-scan scope is undefined and misses known references.** FR-002/AC-003 (spec.md:67, 104) scan "the routing, viewer and editor sources" for `DiagramViewerKind`, `EDITABLE_KINDS`, `KINDS`, `diagramFileEditorFormats`. `DiagramViewerKind` is also referenced in `src/shared/payloads/diagramViewerPayloads.ts:15`, `src/webview/core/extensionEventBus.ts:11` and `src/webview/extensions/contentRenderers/rendererCard.ts:17` — none of which are routing/viewer/editor sources. Name the scan globs (or scan all of `src/`) and state that the payload union itself is replaced, else the check can pass while symbols survive in unlisted files.

3. **Low — Surfaces line still omits two touched files.** spec.md:8 now includes the export/agent files (prior finding fixed) but `src/shared/diagramRegistry.generated.ts` and `src/shared/diagramFormats.ts` appear only in the Files table (spec.md:142-143). Align Surfaces with the Files table.

## Verified (no findings)

- All named files/symbols exist on develop: registry, generator, fences helpers, LinkedContentNode, rendererCard, textDiagramCard, both viewer panels/apps, diagramCliFileEditor, ofkFileEditor, openflowCanvasProvider, diagramCustomEditors, diagramFenceApply, diagramFileDocumentSync, fileHandlers, documentExport, `src/features/llm/`, `src/webview/core/uiDomEmbedCard.ts`, `uiDomPanels.ts`, `samples/diagrams/` (mermaid, ofk, d2, dot).
- Problem claims are true: schema v1; `drawing`/`excalidraw` are two rows and `.openflow.json` is absent (src/shared/diagramFormats.json:48,177); the `drawio` row carries a CLI descriptor and plain `.drawio` extension to be removed (diagramFormats.json:143-167); legacy symbols at diagramViewerPayloads.ts:15, diagramViewerPanel.ts:58, diagramViewerHandler.ts:20, diagramFormats.ts:58; view types `flow.cliDiagram`/`flow.ofk`/`flow.drawing`/`flow.openflowCanvas` in package.json; card shows the filename chip only in external mode (LinkedContentNode.ts:229-238); the viewer's inline "Apply to note" relays through the note webview (src/webview/features/diagramViewerApply.ts:53), and host-side `applyFenceContent` (webview-independent, spec 275) is wired only for modeler/excalidraw today — so FR-013's "extend" framing matches reality.
- Agent tool names match the registered catalog: `flow_validate_diagram`, `flow_get_diagram`, `flow_diagram_syntax` (package.json LM contributions; src/shared/toolRegistryExtrasCapabilities.ts:302,360,445).
- `lint:diagram-registry` exists and is part of `lint:all` (package.json:2936, 2952); `playwright.e2e.config.ts` retries 0 / workers 1 as the Testing section states.
- Traceability: every FR-001..FR-020 has ≥1 verifiable AC; every AC-001..AC-015 maps to ≥1 task; every task cites FRs/ACs. Plan names test layer per file group (plan.md:65-74). Assumptions/exclusions explicit (spec.md:30, 118-128); mockup waived with rationale matching checklist item 4 (spec.md:96); Draft status consistent with unchecked tasks; canvas providers keep their view types so only `flow.cliDiagram`/`flow.ofk` need aliases — internally consistent.
- `.gv` is registered (diagramFormats.json:227), so FR-019's extension list is accurate.

## Residual risk

- The Vega-Lite conflict also lives in spec 233 (dedicated `flow.vegaLite`, schema-v1 row); whichever spec lands second must rebase, and `lint:specs` will not catch the cross-spec contradiction.
- AC-014's "existing commands keep working" is open-ended; its concrete test shape is left to T016.
- "Per-format router branch" detection (FR-002) is heuristic; the table-driven router test over every row is the real guard.
- Prior review flagged AC-013's negative "no per-format branches" assertion as hard to enforce; it still is — scope the source-scan/test shape in T015/T019.
