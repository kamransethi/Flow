# Feature Specification: unified-diagram-experience

**Spec**: `276-unified-diagram-experience`
**Mockup**: `(manual)`
**Created**: 2027-01-01
**Status**: Implemented (2027-01-01)
**Workflow**: spec-kit
**Surfaces**: primary surfaces: `src/shared/diagramFormats.json`, `scripts/generate-diagram-registry.js`, `src/shared/diagramRegistry.generated.ts`, `src/shared/diagramFormats.ts`, `src/shared/diagramFences.ts`, `src/webview/extensions/LinkedContentNode.ts`, `src/webview/extensions/contentRenderers/rendererCard.ts`, `src/webview/extensions/textDiagramCard.ts`, `src/webview/diagram-viewer-panel/diagramViewerApp.ts`, `src/editor/diagramViewerPanel.ts`, `src/webview/cli-diagram-panel/mountDiagramFileViewer.ts`, `src/editor/diagramCliFileEditor.ts`, `src/editor/ofkFileEditor.ts`, `src/editor/openflowCanvasProvider.ts`, `src/editor/diagramCustomEditors.ts`, `src/editor/diagramFenceApply.ts`, `src/editor/diagramFileDocumentSync.ts`, `src/editor/handlers/fileHandlers.ts`, `src/features/documentExport.ts`, `src/features/llm/` <!-- lint-docs-ignore -->
**Default state**: On by default — no feature flag. One registry drives every diagram/drawing type; text diagrams open a single workbench with in-tab source editing and an explicit Save/Apply; canvas types are external-only with a shared top bar Save; existing inline canvas fences stay readable with a legacy cue and Move to file.
**Visual evidence**: `specs/276-unified-diagram-experience/acceptance/ac-001-inline-workbench-split.png`, `ac-001-inline-applied.png`, `ac-005-card-cues.png`, `ac-006-canvas-topbar-save.png`, `ac-009-linked-workbench-split.png`, `ac-009-open-source-beside.png`, `ac-015-close-guard.png` <!-- lint-docs-ignore -->
**Distinct from**: spec 170/215 (diagram viewer tab plus a source pane for inline fences only) and spec 275 (host-side file-is-truth apply for drawing/modeler blocks) by making one registry the single source for every diagram/drawing type's engine, CLI descriptor, interaction model, embed rules, editor routing, save model, card cues, export and agent capability, and by unifying inline and external text-diagram editing into one workbench with no second tab. <!-- lint-docs-ignore -->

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

- **Goal**: Deliver one coherent diagram experience across every supported diagram and drawing type: one registry declares how each type renders (bundled library, side-bundle, CLI, or external app), where its install page is, whether it may be inline or external, how double-click opens it, how it saves, and what cues its card shows. Double-clicking a text diagram opens a single workbench with a live preview and source pane where quick edits save in place (inline fence or linked file) or open side by side in VS Code's text editor. Double-clicking a canvas type opens its full canvas editor with a Save button on top; canvas types stay external. Adding Vega-Lite, PlantUML or five to ten more formats must be a registry row (CLI) or a registry row plus one adapter module (bundled), not a multi-file scavenger hunt.
- **Scope**: registry schema v2 and generator (aliases, engine kinds, adapter contract, CLI descriptor with executable candidates and install page/hint, interaction model including external-app routing, embed rules, file-editor view type, viewer capabilities, save model, card metadata, export and agent capability); generated typed registry, fence parsing, generic TipTap node, generic custom editor contribution and associations, CLI descriptors, agent tool capability and docs table; removal of hard-coded per-format unions and lists with a named source check; registry coverage of canvas/modeler formats and `.openflow.json`; consolidation of the duplicate `drawing`/`excalidraw` rows; card mode cues (inline chip, external filename, legacy canvas cue); one registry-driven open router; canvas external-only enforcement with legacy read path and Move to file; shared top bar Save for Flow-owned canvas editors (Excalidraw, OFK canvas); draw.io treated as external `.drawio.svg` opening the Draw.io Integration extension; one shared text-diagram workbench (preview pan/zoom/minimap, resizable source pane, live preview, problems, save bar) for inline and external text diagrams; host-side file-is-truth apply for Mermaid, OFK text, D2, DOT, Vega-Lite, PlantUML; host-side direct write with revision conflict for linked text files; Open source in VS Code beside action with live sync; explicit save model with dirty indicator, Cmd/Ctrl+S and close guard; accessibility of the workbench and canvas chrome; export/print and agent tools driven from the registry.
- **Assumptions / exclusions**: draw.io is rendered only as `.drawio.svg` and opens the separately installed Draw.io Integration extension (`hediet.vscode-drawio`); Flow does not bundle draw.io and does not claim a Save bar for it; plain `.drawio` is out of scope and has no preview. Canvas types (Excalidraw, OFK canvas, draw.io) are external-only for new inserts; existing inline canvas fences remain readable with a legacy cue and a Move to file action, never auto-migrated. Non-diagram documents (PDF, Office, HTML, spreadsheet) stay in the content-renderer registry for this spec. CLI tools are installed manually from the registry download page (ADR 0028); Flow does not download or install them. No new setting or feature flag. Vega-Lite engine implementation remains owned by spec 233; this spec owns the registry/adapter contract that makes it cheap.
- **Confirmed paraphrase**: the owner asked for a holistic single drawing registry covering built-in libraries, CLI executable name, CLI download page and other parameters so 5–10 more types (Vega-Lite now, PlantUML later) are cheap; subtle card cues for type and inline-vs-file; double-click on Excalidraw, draw.io and OFK canvas opening the full canvas with a Save button on top and keeping those types external; double-click on code-to-diagram types (D2, Mermaid, Vega-Lite, Graphviz) showing the preview with quick edits and saves there or side by side in a VS Code text editor; and a note that draw.io is only `.drawio.svg` opening the separately installed Draw.io extension.

## Approaches considered

- **Option 1 (chosen)**: registry schema v2 in `src/shared/diagramFormats.json` plus generator-emitted artifacts and one generic runtime router/workbench. A row declares engine, CLI descriptor, interaction, embed rules, save model, card metadata and capabilities; the generator emits typed maps, fence parsing, TipTap node registration, custom editor contributions, CLI descriptors, agent capability and docs. Bundled engines implement one adapter contract; CLI engines need no adapter code.
- **Option 2**: keep per-format renderers/editors and add a thin lookup table for routing. Rejected: every new format still edits unions (`DiagramViewerKind`, `EDITABLE_KINDS`, `KINDS`, `diagramFileEditorFormats`), custom-editor registrations and docs; the drift that caused the current four editing surfaces remains.
- **Option 3**: runtime-loaded registry JSON. Rejected: VS Code custom-editor contributions, commands and webview bundles are build-time artifacts (ADR 0021); runtime loading cannot register editors or bundles.
- **Option 4**: bundle draw.io inside Flow to get a unified canvas Save bar. Deferred: heavy third-party embed with its own save model; the owner confirmed draw.io is `.drawio.svg` opened by the external Draw.io extension. Keep the registry row external-only and revisit only if the owner asks.

## Problem

Diagram editing is fragmented and adding formats is expensive:

- **Four editing surfaces and two viewer implementations.** Double-click on a linked `.mmd` opens the diagram viewer tab (`src/webview/diagram-viewer-panel/diagramViewerApp.ts`), whose only source action is Open in text editor, which opens a second tab in Flow's preview-first file editor (`src/webview/cli-diagram-panel/mountDiagramFileViewer.ts`); Edit source there reveals a side-by-side textarea with no Save button, relying on VS Code's dirty close prompt. Inline fences have a third path (the viewer's own source pane with Apply to note relayed through the note webview) and a fourth (the card's inline split editor plus raw Markdown in VS Code). Canvas types open modelers/panels with inconsistent save chrome.
- **Capability is scattered outside the registry.** `DiagramViewerKind`, `EDITABLE_KINDS`, `KINDS`, `diagramFileEditorFormats()`, per-format custom editor view types (`flow.cliDiagram`, `flow.ofk`, `flow.drawing`, `flow.openflowCanvas`), per-format renderers and per-format strings duplicate what a row could declare. `.openflow.json` is not in the registry; `drawing` and `excalidraw` duplicate Excalidraw with inconsistent extensions.
- **No inline cue.** The card header shows `Type / filename` only for external files (`src/webview/extensions/LinkedContentNode.ts`); inline blocks hide the separator and file chip, so users cannot tell an inline fence from a linked file at a glance.
- **Canvas types can be embedded inline** even though they are full-canvas experiences, and their editors lack a consistent Save-on-top bar.
- **Adding a format is multi-file work.** Spec 233 (Vega-Lite) needs generator changes for aliases and a new custom editor, a side bundle, a webview chunk, a renderer, viewer kind changes, agent tools and docs. PlantUML would repeat the same pattern by hand.
- **Save is implicit.** The preview-first file editor applies edits to the `TextDocument` after a debounce and marks it dirty; there is no Save button, dirty badge or close guard in the editor itself, and inline apply still depends on a live note webview for Mermaid/OFK/D2/DOT.

## User scenarios

- As a note author, I double-click an inline Mermaid block, see the preview and source side by side in one tab, edit the syntax, click Apply to note, and the fence in my note updates with the note marked dirty and a one-step Undo.
- As a note author, I double-click a linked `.mmd` file, edit it in the same workbench tab (no second tab), click Save, and the file is written with a dirty/saved indicator; Cmd/Ctrl+S saves and closing with unsaved changes asks Save/Discard/Cancel.
- As a note author, I choose Open source in VS Code from the workbench and the raw `.mmd` file (or the note scrolled to the fence for an inline block) opens beside the preview; edits there update the preview live.
- As a note author, I see `Mermaid · Inline` on an inline block and `Mermaid / order_pipeline.mmd` on a linked file; a legacy inline drawing shows `Inline (legacy)` and offers Move to file.
- As a drawing author, I double-click my `.excalidraw` or `.openflow.json` canvas, edit, and click the Save button on top (or Cmd/Ctrl+S); closing with unsaved changes prompts.
- As a draw.io user, I double-click a `.drawio.svg` card and the Draw.io Integration extension opens; Flow shows the card as external with its filename and does not pretend to save it.
- As a user, I insert a new drawing or canvas and Flow creates a linked file instead of an inline fence.
- As a keyboard or screen-reader user, I can move focus through the workbench (preview, source pane, save bar, close guard), save with the keyboard, and hear dirty/saved/conflict state announced.
- As a maintainer, I add PlantUML by adding one CLI registry row (executable, args, install page, extensions, fence) and it gets a fence card, file editor, viewer, install/error UI, export and agent validation with no adapter code; I add Vega-Lite by adding one row plus one adapter module.
- As an agent, I call `flow_validate_diagram`, `flow_get_diagram` and `flow_diagram_syntax` for any registered format, including newly added rows, with no per-format branches.

## Requirements

- **FR-001**: `src/shared/diagramFormats.json` is the single source of truth for every diagram/drawing type (inline and external). Each row declares: `id`, `label`, `aliases`, `fence`, `extensions`, `icon`, `accent`, `engine` (`kind`: bundled | side-bundle | cli | external-app; `adapter`; `bundle`; `hostTwin`), optional `cli` (`commandCandidates`, `versionArgs`, `renderArgs`, `inputExtension`, `outputExtension`, `timeoutMs`, `install.docsUrl`, `install.hint`), `interaction` (`text` | `canvas` | `modeler` | `external`), `embed` (`inline`, `external`), `fileEditor` (view type or `null`), `viewer` capabilities (`open`, `sourcePane`, `minimap`), `save` (`inline`: apply-to-note | save-file; `external`: save-file), `export` formats, and `agent` capability flags. `fileEditor` and `viewer` are defined per interaction: `text` rows use `flow.diagram` with `viewer.open: true`; `canvas` and `modeler` rows keep their existing provider view type (or `null` when the provider is not a custom editor) with `viewer.open: false`, `sourcePane: false`, `minimap: false`; `external` rows have `fileEditor: null` and `viewer.open: false`.
- **FR-002**: `scripts/generate-diagram-registry.js` validates the schema and emits every derived artifact from the rows: typed registry and capability maps, fence parsing with aliases (unique, non-colliding), generic TipTap node registration, generic custom-editor contribution and editor associations in `package.json`, CLI descriptors, agent tool capability, card metadata and the docs format table. `lint:diagram-registry` fails when generated outputs are stale and also scans the routing, viewer and editor sources for the removed legacy symbols (`DiagramViewerKind`, `EDITABLE_KINDS`, `KINDS`, `diagramFileEditorFormats`) and for per-format branches in the router path; a Jest test asserts the legacy symbols are no longer exported. Hard-coded per-format lists and unions are removed or derived from the registry.
- **FR-003**: The registry covers every diagram/drawing type including canvas and modeler formats and `.openflow.json`; the duplicate `drawing`/`excalidraw` rows are consolidated into one Excalidraw row (fence `drawing` as a legacy alias, extension `.excalidraw`); `.openflow.json` is an OFK canvas row; draw.io is an external-only row for `.drawio.svg` only (plain `.drawio` is out of scope and has no preview) that opens the Draw.io Integration extension, with no CLI descriptor and no Flow export path (the `.drawio.svg` file is already an image and the Draw.io extension owns editing; the legacy `drawio` CLI descriptor is removed).
- **FR-004**: Adding a CLI format requires only a registry row and no adapter code; adding a bundled or side-bundle format requires one registry row plus one adapter module implementing the shared adapter contract. The generator supports fence aliases and validates collisions.
- **FR-005**: One adapter contract for bundled/side-bundle engines covers preview rendering, host-twin/static SVG for export and agent validation, optional interactive mount, theme handling and dispose; the inline card, workbench, file editor, export and agent tools all consume the same adapter.
- **FR-006**: Every diagram/drawing card shows subtle header cues: type label (registry-driven), external filename chip, and for inline blocks a low-contrast `Inline` chip with a tooltip naming the fence. Legacy inline canvas blocks show `Inline (legacy)` plus a `Move to file` action. The card `aria-label` and the workbench/editor tab header include type and mode.
- **FR-007**: Card header metadata (label, icon, accent) comes from the registry, not per-renderer strings.
- **FR-008**: One registry-driven open router decides double-click and Open editor behavior from `interaction`: `canvas` opens the Flow canvas editor tab; `text` opens the shared text-diagram workbench; `modeler` opens the full-screen modeler; `external` opens the external-app handler (for draw.io, the Draw.io Integration extension) and never mounts a Flow canvas. No per-format if-chains remain in the routing path; the router is covered by a table-driven test over every registry row.
- **FR-009**: Canvas types (Excalidraw, OFK canvas, draw.io) are external-only (`embed.inline: false`): new inserts create linked files; existing inline canvas fences remain readable with the legacy cue and `Move to file`; no new inline canvas fence is created.
- **FR-010**: Flow-owned canvas editors (Excalidraw, OFK canvas) show a shared top bar with type badge, file name, dirty indicator, primary Save button, Cmd/Ctrl+S and close guard; Save writes the file and clears dirty. draw.io is external via the Draw.io Integration extension: Flow shows the `.drawio.svg` preview card and double-click opens the extension; Flow does not claim a Save bar for draw.io.
- **FR-011**: Modeler types (BPMN, DMN, Form) keep opening their full-screen modeler with Apply to note / Save per spec 275.
- **FR-012**: One shared text-diagram workbench component (preview with pan/zoom/minimap, resizable source pane, live preview, problems/errors, save bar) serves inline fences and external files for all `text` formats, replacing the two viewer implementations for text diagrams. Double-click on any text diagram opens it in split mode (preview plus source pane).
- **FR-013**: Inline text-diagram Save/Apply writes only the fence body in the note `TextDocument` from the extension host (exact body range, conflict stop, one-step Undo), marks the note dirty and does not depend on the note webview being alive; covers Mermaid, OFK text, D2, DOT, Vega-Lite and PlantUML. Apply preserves the opener line and any alias fence name; it never rewrites the opener.
- **FR-014**: External text-diagram Save writes the linked file directly from the host with a revision conflict check, dirty/saved indicator, Cmd/Ctrl+S, close guard and live preview; editing never opens a second tab.
- **FR-015**: A secondary Open source in VS Code action opens the raw file (external) or the note scrolled to the fence (inline) beside the preview in VS Code's native text editor, with live sync back into the preview.
- **FR-016**: A missing CLI shows the registry install page, CLI name, install hint and Check again; render errors show line diagnostics and keep the source editable.
- **FR-017**: One save model across workbench and canvas editors: explicit primary Save/Apply, dirty indicator, Cmd/Ctrl+S and close prompt (Save/Discard/Cancel); never rely on VS Code's close prompt as the only save path.
- **FR-018**: Export/print and agent tools (`flow_validate_diagram`, `flow_get_diagram`, `flow_diagram_syntax`) read capabilities from the registry; new registry rows get export and agent support without per-format branches.
- **FR-019**: Existing notes and files keep working: `.mmd`, `.d2`, `.dot`, `.gv`, `.ofk` open in the shared workbench; existing inline fences render; legacy custom-editor view types (`flow.cliDiagram`, `flow.ofk`) stay registered as aliases delegating to the generic provider so restored tabs keep working; existing commands keep working; the inline samples in `samples/diagrams/` render and edit.
- **FR-020**: Accessibility of the workbench and canvas chrome: visible focus, keyboard navigation across preview, source pane, save bar and close guard, Escape cancels the close guard, and screen-reader announcements (`aria-live`) for dirty/saved transitions, conflicts and errors, following the repo's accessibility checklist.

## Clarifications

- **draw.io**: rendered only as `.drawio.svg` and opened by the separately installed Draw.io Integration extension (`hediet.vscode-drawio`); plain `.drawio` is out of scope and has no preview. Flow does not bundle draw.io and does not show a Flow Save bar for it. External-only; legacy inline `drawio` fences stay readable with Move to file. The row has no CLI descriptor and no Flow export path; the legacy `drawio` CLI descriptor is removed in the v2 migration.
- **Canvas types**: external-only for new inserts; existing inline canvas fences are not auto-migrated, they show `Inline (legacy)` and a Move to file action.
- **Registry scope**: diagrams and drawings only (Mermaid, OFK text, OFK canvas, Excalidraw, draw.io, D2, DOT, BPMN, DMN, Form). PlantUML (CLI) and Vega-Lite (side-bundle) rows are proven end-to-end by generator tests; the actual registry rows land with their engines (Vega-Lite engine owned by spec 233). Non-diagram documents (PDF, Office, HTML, spreadsheet) stay in the content-renderer registry for now.
- **Card cue style**: low-contrast text pill `Inline` (with tooltip naming the fence) beside the type label; external keeps the filename chip.
- **Editor view types**: one generic `flow.diagram` custom editor for `text` rows; canvas editors keep their Flow panel providers (Excalidraw, OFK canvas) with the shared top bar; modelers keep their providers. Legacy view types `flow.cliDiagram` and `flow.ofk` stay registered as aliases delegating to the generic provider so restored tabs keep working.
- **Save semantics**: inline = Apply to note (host fence-body edit, note dirty, one-step Undo); external = Save file (host write, revision conflict).
- **Aliases**: aliases are accepted on read; inline Apply preserves the opener and alias and writes only the body; the canonical fence is written only for new inserts and conversions.
- **No mockup**: behavior is fully described by FR/AC; no mockup artifact is produced, and acceptance screenshots land with implementation (waives checklist item 4).
- **a11y / i18n / telemetry**: accessibility is covered by FR-020; the repo has no telemetry surface, so no telemetry requirement; webview strings are English-only repo convention (no webview i18n layer), so new strings follow the existing pattern.
- **Workbench refinements (spec 277)**: the shared text-diagram workbench keeps split mode by default but the source pane folds from the top toolbar, resizes by an explicit divider, uses plain wheel zoom, and replaces Open source in VS Code with Edit in IDE (inline dirty Save/Revert/Cancel guard, source pane collapses on open); see `specs/277-diagram-workbench-refinements/spec.md`.
- **PlantUML / Vega-Lite**: a CLI row (executable candidates, render args, `.puml` extension, install page and Java hint) and a side-bundle row plus adapter are proven by generator tests with no adapter code for the CLI row; the live registry rows ship with their engine work, and Vega-Lite engine implementation stays in spec 233.

## Acceptance criteria

- **AC-001** (Journey, FR-001, FR-002, FR-006): Inline Mermaid card shows `Mermaid · Inline`; double-click opens the workbench in split mode; editing and Apply to note updates the fence on disk, marks the note dirty, and Undo restores the prior body; acceptance screenshot captured.
- **AC-002** (FR-001, FR-003, FR-004): Generator tests prove a PlantUML CLI row produces fence parsing, editor association, CLI descriptor, install page and agent capability with no adapter code; a Vega-Lite side-bundle row plus adapter works; duplicate ids/fences/aliases/extensions fail validation.
- **AC-003** (FR-002, FR-003): `lint:diagram-registry` is green, its source scan fails on any reintroduced legacy symbol (`DiagramViewerKind`, `EDITABLE_KINDS`, `KINDS`, `diagramFileEditorFormats`) or per-format router branch, and a Jest test asserts the legacy symbols are no longer exported; `.openflow.json` is in the registry; `drawing`/`excalidraw` are consolidated.
- **AC-004** (FR-004, FR-005): Adapter contract tests cover preview render, host-twin static SVG, theme and dispose for a bundled adapter; a CLI row requires no renderer module.
- **AC-005** (Journey, FR-006, FR-007): External `.mmd` card shows `Mermaid / file.mmd`; inline card shows `Mermaid · Inline`; legacy inline drawing shows `Inline (legacy)` and Move to file; card `aria-label` includes type and mode; screenshots captured.
- **AC-006** (Journey, FR-008, FR-009, FR-010): Double-click on `.excalidraw` and `.openflow.json` opens the full canvas with the shared top bar Save; edit plus Save writes the file and clears dirty; Cmd/Ctrl+S saves; closing with unsaved changes prompts Save/Discard/Cancel; a new canvas insert creates a linked file and no inline canvas fence.
- **AC-007** (FR-003, FR-008, FR-009, FR-010): Double-click on `.drawio.svg` opens the Draw.io Integration extension; the router routes the draw.io row through `interaction: external` and never mounts a Flow canvas (table-driven router test); the card shows the draw.io type and filename; an inline `drawio` fence is read-only legacy with Move to file.
- **AC-008** (FR-011): BPMN, DMN and Form double-click opens the full-screen modeler and Apply to note writes the fence or linked file per spec 275.
- **AC-009** (Journey, FR-012, FR-014, FR-015): Double-click on a linked `.mmd` opens the workbench split in one tab with no second tab; edit plus Save writes the file with a dirty/saved indicator; Cmd/Ctrl+S saves; Open source in VS Code opens the file beside and edits sync back to the preview; screenshots captured.
- **AC-010** (FR-013, FR-017): Inline Mermaid, OFK, D2 and DOT apply host-side with the note webview disposed; a concurrent note change stops with a conflict message and writes nothing; Undo restores; the note is marked dirty and no edit is silently lost; an alias opener is preserved on apply.
- **AC-011** (FR-015, FR-017): Inline Open source in VS Code opens the note at the fence line beside the preview; editing there updates the preview live; closing with unsaved changes prompts Save/Discard/Cancel.
- **AC-012** (FR-016): A missing CLI (D2, DOT or PlantUML) shows the CLI name, install page, hint and Check again; a render error shows line diagnostics with the source still editable.
- **AC-013** (FR-018): Export/print and `flow_validate_diagram`, `flow_get_diagram`, `flow_diagram_syntax` work for every registry row and read capability flags; PlantUML CLI and Vega-Lite side-bundle adapter rows are covered by generator tests with no per-format branches; tests cover each capability flag.
- **AC-014** (FR-019): Existing samples in `samples/diagrams/` and existing `.mmd`, `.ofk`, `.d2`, `.dot`, `.gv` files open, edit and save; legacy view-type aliases keep restored tabs working; existing commands keep working.
- **AC-015** (FR-020): Keyboard-only Playwright/E2E journey moves focus through preview, source pane, save bar and close guard, saves with the keyboard, cancels the close guard with Escape, and asserts `aria-live` announcements for dirty/saved and conflict states.

## Out of scope

- Bundling draw.io or implementing a Flow-owned draw.io canvas.
- Plain `.drawio` preview or editing.
- Flow-side draw.io export/print (the `.drawio.svg` is already an image; the Draw.io extension owns the file).
- Auto-migrating existing inline canvas fences to files.
- Folding non-diagram documents (PDF, Office, HTML, spreadsheet) into the diagram registry.
- Implementing the Vega-Lite engine (owned by spec 233) beyond the registry row and adapter contract.
- Automatic CLI installation or downloads (ADR 0028).
- Telemetry, and a webview localization/i18n layer.
- Changing the note editor's WYSIWYG model or Markdown serialization rules.

## Testing

- Layer: Jest unit tests for registry generator, source-scan check, open router (table-driven over every row), adapter contract, host fence apply/conflict/undo, host file write/conflict, card cue rendering and capability flags; Playwright webview harness for the workbench, card cues, canvas top bar and keyboard/a11y journey; real VS Code E2E journeys with screenshots; `npm run gate`.
- Proof: `npm run lint:diagram-registry` (also part of `lint:all`, which `npm run gate` always runs per `harness/config/validation.json`); focused Jest suites for registry, router, adapter, workbench and host apply/write; `npm run test:playwright`; `npm run test:e2e -- <spec>` for the journeys in AC-001, AC-005, AC-006, AC-009; `npm run gate`.
- E2E harness: existing suite under `src/__tests__/e2e/` with `playwright.e2e.config.ts` (`retries: 0`, `workers: 1`); deterministic waits are enforced by `lint:test-waits`; flakes are fixed, not retried; acceptance screenshots are recorded under the spec's acceptance folder.

## Files

| File | Role |
| --- | --- |
| `src/shared/diagramFormats.json` | Registry schema v2 rows for every diagram/drawing type. |
| `scripts/generate-diagram-registry.js` | Validate rows and emit registry, fence parsing, editor contributions, CLI descriptors, agent capability and docs table; source scan for legacy symbols. |
| `src/shared/diagramRegistry.generated.ts` | Generated typed registry and capability maps. |
| `src/shared/diagramFormats.ts` | Lookup helpers over the generated registry. |
| `src/shared/diagramFences.ts` | Descriptor helpers derived from the registry. |
| `src/webview/extensions/LinkedContentNode.ts` | Card header cues (inline chip, filename, legacy cue) and open routing. |
| `src/webview/extensions/contentRenderers/rendererCard.ts` | Shared card actions and registry metadata. |
| `src/webview/extensions/textDiagramCard.ts` | Inline card quick-edit and open routing. |
| `src/webview/diagram-viewer-panel/diagramViewerApp.ts` | Replaced or folded into the shared text-diagram workbench. |
| `src/editor/diagramViewerPanel.ts` | Host viewer panel; folded into the shared workbench. |
| `src/webview/cli-diagram-panel/mountDiagramFileViewer.ts` | File-editor shell; folded into the shared workbench. |
| `src/editor/diagramCliFileEditor.ts` | Generic `flow.diagram` custom editor provider and legacy view-type aliases. |
| `src/editor/ofkFileEditor.ts` | OFK text editor adapter on the generic provider. |
| `src/editor/openflowCanvasProvider.ts` | OFK canvas editor with shared top bar Save. |
| `src/editor/diagramCustomEditors.ts` | Excalidraw canvas editor with shared top bar Save. |
| `src/editor/handlers/fileHandlers.ts` | draw.io `.drawio.svg` open path and registry-driven open routing. |
| `src/editor/diagramFenceApply.ts` | Host fence apply core extended to all text formats. |
| `src/editor/diagramFileDocumentSync.ts` | Host file write sync and revision conflict for linked text files. |
| `samples/diagrams/` | Inline samples for Mermaid, OFK, D2 and DOT. |
| `specs/276-unified-diagram-experience/` | This spec, plan, tasks, checklist and acceptance evidence. |
