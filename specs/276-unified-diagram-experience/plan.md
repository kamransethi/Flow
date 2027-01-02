# Implementation Plan: unified-diagram-experience

**Spec**: [spec.md](spec.md)
**Created**: 2027-01-01

## Approach

- Extend the existing registry (`src/shared/diagramFormats.json`) and generator (`scripts/generate-diagram-registry.js`) into the single source of truth for every diagram/drawing type, then make runtime code consume generated capability maps instead of hard-coded unions and per-format branches.
- Keep the smallest complete change per phase: registry + generator first, then card cues and the open router, then one shared text-diagram workbench with host-side saves, then export/agent capability and compatibility.
- Reuse existing pieces: `src/editor/diagramFenceApply.ts` (host fence apply), `src/editor/diagramFileDocumentSync.ts` (TextDocument sync), `src/webview/core/uiDomEmbedCard.ts` (card chrome), `src/webview/core/uiDomPanels.ts` (panel shell), `src/core/graph/diagramCli.ts` (CLI seam), `src/shared/diagramFences.ts` (descriptor helpers), and the existing `samples/diagrams/` inline samples.

## Architecture and contracts

### Registry schema v2

One row per format in `src/shared/diagramFormats.json`:

- Identity: `id`, `label`, `aliases`, `fence`, `extensions`, `icon`, `accent`.
- Engine: `engine.kind` (`bundled` | `side-bundle` | `cli` | `external-app`), `engine.adapter`, `engine.bundle`, `engine.hostTwin`.
- CLI (when `engine.kind` is `cli`): `commandCandidates`, `versionArgs`, `renderArgs`, `inputExtension`, `outputExtension`, `timeoutMs`, `install.docsUrl`, `install.hint`.
- Interaction: `interaction` (`text` | `canvas` | `modeler` | `external`).
- Embed rules: `embed.inline`, `embed.external`.
- Editor: `fileEditor` (view type or `null`), `viewer.open`, `viewer.sourcePane`, `viewer.minimap`.
- Save: `save.inline` (`apply-to-note` | `save-file`), `save.external` (`save-file`).
- Capabilities: `export` formats, `agent.validate`, `agent.get`, `agent.syntax`.

Per-interaction values: `text` rows use `fileEditor: flow.diagram` and `viewer.open: true`; `canvas` and `modeler` rows keep their existing provider view type (or `null`) with `viewer.open: false`, `sourcePane: false`, `minimap: false`; `external` rows have `fileEditor: null` and `viewer.open: false`.

### Generated artifacts

`scripts/generate-diagram-registry.js` validates uniqueness (ids, fences, aliases, extensions, CLI ids) and emits:

- `src/shared/diagramRegistry.generated.ts` (typed rows and capability maps).
- Fence parsing and alias handling.
- Generic TipTap diagram node registration and generic content-renderer wiring.
- `package.json` custom-editor contribution for the generic `flow.diagram` text-diagram editor plus editor associations.
- CLI descriptors consumed by `src/core/graph/diagramCli.ts` and the Doctor check.
- Agent tool capability for `flow_validate_diagram`, `flow_get_diagram`, `flow_diagram_syntax`.
- Card metadata (label, icon, accent) and the docs format table.

`lint:diagram-registry` (`--check`) also scans the routing, viewer and editor sources for the removed legacy symbols (`DiagramViewerKind`, `EDITABLE_KINDS`, `KINDS`, `diagramFileEditorFormats`) and for per-format branches in the router path; a Jest test asserts the legacy symbols are no longer exported.

### Adapter contract

Bundled and side-bundle engines implement one adapter interface: `render(source, context)` for the webview preview, `renderStatic(source, context)` (host twin) for export and agent validation, optional `mount(target, result)` for interactive engines, theme handling and `dispose()`. CLI engines need no adapter; the CLI seam renders from the row descriptor.

### Open router and save model

- `openDiagram(entry, context)` reads `interaction` and `embed` from the generated registry: `canvas` opens the Flow canvas editor tab, `text` opens the shared workbench in split mode, `modeler` opens the full-screen modeler, `external` opens the external-app handler (draw.io → Draw.io Integration extension) and never mounts a Flow canvas. A table-driven test covers every registry row.
- Inline `text` saves go through the host fence apply (exact fence-body range, conflict stop, note dirty, one-step Undo), independent of the note webview. Apply preserves the opener line and any alias fence name; it never rewrites the opener. Canonical fences are written only for new inserts and conversions.
- External `text` saves write the linked file from the host with a revision conflict check.
- Canvas editors share a top bar (type badge, file name, dirty indicator, primary Save, Cmd/Ctrl+S, close guard).
- draw.io stays external: `.drawio.svg` double-click opens `hediet.vscode-drawio`; no Flow Save bar; plain `.drawio` is out of scope. Its legacy CLI descriptor and Flow export path are removed in the v2 migration (the SVG is already an image and the extension owns editing).

### Accessibility

The workbench and canvas chrome follow the repo's accessibility checklist: visible focus, keyboard navigation across preview, source pane, save bar and close guard, Escape cancels the close guard, and `aria-live` announcements for dirty/saved transitions, conflicts and errors.

### Backward compatibility

- Existing inline canvas fences (`drawing`, `excalidraw`, `drawio`) render read-only with `Inline (legacy)` and `Move to file`.
- Existing `.mmd`, `.d2`, `.dot`, `.gv`, `.ofk` files open in the shared workbench through the generic editor view type. Legacy view types `flow.cliDiagram` and `flow.ofk` stay registered as aliases delegating to the generic provider so restored tabs keep working.
- Aliases are accepted on read; inline Apply preserves the opener and alias; canonical fences are written only for new inserts and conversions.

## Files and layers

- Shared registry and generator: `src/shared/diagramFormats.json`, `scripts/generate-diagram-registry.js`, `src/shared/diagramRegistry.generated.ts`, `src/shared/diagramFormats.ts`, `src/shared/diagramFences.ts` — Jest unit tests for validation, generation and the legacy-symbol source scan.
- Webview cards and routing: `src/webview/extensions/LinkedContentNode.ts`, `src/webview/extensions/contentRenderers/rendererCard.ts`, `src/webview/extensions/textDiagramCard.ts` — Playwright webview tests and Jest DOM tests.
- Text workbench: `src/webview/diagram-viewer-panel/diagramViewerApp.ts`, `src/webview/cli-diagram-panel/mountDiagramFileViewer.ts`, `src/editor/diagramViewerPanel.ts`, `src/editor/diagramCliFileEditor.ts`, `src/editor/ofkFileEditor.ts` — Playwright and real VS Code E2E; port the existing pan/zoom/minimap tests before deleting the old shell.
- Canvas editors: `src/editor/diagramCustomEditors.ts`, `src/editor/openflowCanvasProvider.ts` — E2E for Save bar, dirty state and close guard.
- Host apply and file write: `src/editor/diagramFenceApply.ts`, `src/editor/diagramFileDocumentSync.ts` — Jest host tests plus E2E.
- draw.io and open routing: `src/editor/handlers/fileHandlers.ts` — Jest handler tests and table-driven router tests.
- Export and agent: `src/features/documentExport.ts`, `src/features/llm/` — Jest tests for capability-driven export and agent tools. <!-- lint-docs-ignore -->
- Samples: `samples/diagrams/` — used as the manual/E2E fixture set.

## Risks and out of scope

- **Registry migration risk**: removing hard-coded unions touches viewer, editor and handler code; mitigate by deriving maps from the generated registry, the `lint:diagram-registry` source scan and a compatibility test for existing file extensions and commands.
- **Two workbench implementations**: folding the viewer and file-editor shells into one component risks regressions in pan/zoom/minimap and CLI error UI; mitigate by porting the existing viewer's pan/zoom/minimap tests before deleting the old shell and keeping the shared panel shell.
- **Open tabs on view-type migration**: VS Code stores the view type in tab state; legacy `flow.cliDiagram` and `flow.ofk` stay registered as aliases delegating to the generic provider so restored tabs keep working.
- **Legacy inline canvas fences**: user notes may contain them; keep read-only rendering and Move to file, never auto-migrate.
- **draw.io**: no Flow Save bar and no Flow export path because the external extension owns the editor and the `.drawio.svg` is already an image; accepted per owner confirmation. Plain `.drawio` is out of scope.
- **E2E flakiness**: the existing E2E harness (`src/__tests__/e2e/`, `playwright.e2e.config.ts` with `retries: 0`, `workers: 1`) has no retry/quarantine mechanism; deterministic waits are enforced by `lint:test-waits`, flakes are fixed rather than retried, and acceptance screenshots are recorded.
- **Out of scope**: bundling draw.io, plain `.drawio`, auto-migrating inline canvas fences, non-diagram documents in the registry, Vega-Lite engine implementation (spec 233), CLI auto-install, telemetry, webview i18n.
