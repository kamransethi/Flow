---
id: "0008"
title: "Panels, containers and embeds"
status: active
date: "2026-09-21"
---

# ADR 0008 — Panels, containers and embeds

## Rule

**External container persistence.** External-file containers (BPMN, DMN, Gantt, Excalidraw, spreadsheet) read through the resource broker, stage edits in the draft registry, and write only through acknowledged, revisioned requests. Do not add fire-and-forget writes or time-window echo suppression.

- **Resource broker** (`src/webview/core/externalResourceBroker.ts`): read-only, keyed by (document URI, normalized path); dedupes reads, correlates by request id, tracks `deferred | loading | ready | missing | error`, stores the host-computed revision, fans watcher updates to subscribers, lazy-loads near the viewport.
- **Draft registry** (`src/webview/core/pendingExternalWrites.ts`): editable sidecars only; states `clean | dirty | saving | error | conflict`; `saveOne`, `saveAll`, retry, dirty subscription; failed writes stay dirty.
- **Writes** carry `requestId`, `expectedRevision`, `overwrite` and a `text` or IronCalc-base64 payload. The host replies `LINKED_FILE_WRITE_RESULT` with `ok | conflict | error`, the new revision and a safe message. A revision mismatch offers Overwrite / Reload / Cancel, never a silent overwrite.
- The revision comes from raw file bytes/stat, never from converted preview content. `.xlsx` stays binary (ADR 0014); text sidecars use atomic sibling-temp-file replacement; writes serialize per canonical path.
- File watchers are scoped by (document URI, canonical file URI), allow multiple subscribers and are disposed with the editor. Self-write echo is decided by revision/request id.
- **Main Save** (`saveDocument()` in `src/webview/core/editorSync.ts`) is the single entry point: validate Markdown, capture drafts, await all dirty sidecar writes, then save Markdown. Markdown still saves if a sidecar write fails; the failure is reported once with Retry and the container stays dirty.
- The shared NodeView owns loading, the header save icon, conflict UI and cleanup; `ContentRenderer` stays format-specific. Standalone Explorer CSV/XLSX editors (`src/editor/xlsx/xlsxCustomEditor.ts`) keep direct Save. Detached editors "Apply into container" rather than saving on close.

**Panels are a table displayMode.** Panels are the existing `Table` node with a `displayMode: "table" | "panels"` attribute (default `"table"`), set in `src/webview/core/editorExtensions.ts`. Do not add panel-specific ProseMirror node types, and reuse table infrastructure for every structural operation.

- **Markdown:** a `::: panels` fence around an ordinary GFM table (`src/webview/extensions/panelsTableWrapper.ts`). Its tokenizer delegates to `marked`'s table tokenizer via `helper.blockTokens` and stamps `displayMode: "panels"`. The Table `renderMarkdown` in `editorExtensions.ts` emits the fence only when the mode is `panels`.
- **Cell content:** an ordinary table cell (any blocks) plus an optional `panelIcon` cell attribute. On disk the icon is the cell's first line, `:name:` or `:icon[set:name]:`. `src/webview/utils/panelCellIcon.ts` converts at the Markdown boundary only (`extractPanelIcons` on parse, `injectPanelIcons` in the table `renderMarkdown`). Icon ids are parsed by `src/shared/iconRef.ts`.
- **Commands** (`src/webview/extensions/panelsCommands.ts`): `insertPanelsTable`, `convertTableToPanels` and `convertPanelsToTable`. Convert only flips `displayMode` via `setNodeMarkup` and never touches cell content; they are exposed through `src/webview/utils/sharedTableOps.ts`, insert is in the Table dropdown (`src/webview/features/tableInsert.ts`).
- **Reorder** uses the existing Move row/column buttons in `sharedTableOps.ts`. Do not add drag handles: the editor has no drag-and-drop for structured content.
- **Decoration-forwarding invariant:** `displayMode` must reach the DOM through a ProseMirror `Decoration` (`data-display-mode="panels"`, built in `src/webview/extensions/panelsCellDecorations.ts`), never through `renderHTML` or a nodeView alone. `columnResizing` installs its own competing table nodeView that drops `renderHTML` attributes. CSS targets `.tableWrapper[data-display-mode="panels"]`, not `table[...]`, because the attribute lands on the wrapper.
- **Wrapper pattern:** any future `:::`-fenced wrapper around an existing node follows the same shape: a small `Extension` with its own `markdownTokenizer` that delegates to the existing node's parsing.
- **Export:** panel icons are dropped from HTML/PDF/DOCX output by design; the icon is a widget decoration (ADR 0005).

**Embed cards.** Mermaid, Drawing, BPMN and Spreadsheet blocks render through `createEmbedCard` (`src/webview/core/uiDomEmbedCard.ts`, `shared/ui/embed-card.css`): preview, hover toolbar in fixed order (Open editor, Copy, Export ▾, ⋯), one save badge (Unsaved, Saving…, Saved, Save failed) and shared loading, empty and error states.

- An embed is edited in place only when the in-place editor cannot lose data for that format: Mermaid (split source and live preview) and `.xlsx` (live grid). `.csv` shows a read-only table; Drawing and BPMN preview only. The Markdown each embed writes does not change.
- The linked-content container owns storage mode, rename and save, and passes them with `openEditor` through `ExternalRenderContext.moreActions`; renderers merge them into ⋯. Export ▾ writes files through `EXPORT_EMBED_FILE` (`editor/handlers/embedExportHandler.ts`).
- Code and table of contents use the same card, headerless: no 32px header row; type actions (code: language chip, Wrap, Copy) sit in the same overlaid toolbar. The card has a missing-file state (warning row, path, Locate file, Try again). Every selected embed shows one look, `outline: var(--focus-ring); outline-offset: 2px`, with no glow or pulse; cards carry no vertical margin.
- **Document embeds:** the `![[doc]]` syntax alone in a paragraph renders as a `"document"` embed card (`extensions/wikilinkEmbedCard.ts`): title with the `file` codicon, a read-only excerpt in `.md-prose md-prose-compact`, Open, and a missing state with Create page. Inline `![[doc]]` stays a chip. The node stays an inline `wikilink`; the Markdown does not change.

**File editors and library mode.** `.bpmn` and `.excalidraw` (`flow.drawing`) custom editors use VS Code's document model: edits apply to the document, so dirty state, ⌘S, Revert, backups and hot exit work, and they show no Cancel/Apply. A panel opened from a block in a note shows [Cancel] [Apply to note] in the PanelShell actions slot, and Cancel discards. Outside changes are applied in place without reloading the webview. Titles read "Name — file".

- A panel bundle may also run as a library inside the main editor webview: without its `FLOW_*_INIT` global it only publishes a `window` API and never acquires the VS Code API. The main webview loads it on demand with the page's CSP nonce. BPMN preview SVGs are rendered this way (`bpmn-panel/previewLoader.ts`, `offscreenPreview.ts`); no hidden tab or extra webview opens.

## Enforcement

`npm run lint:arch` rule `container-format-agnostic` keeps the shared container free of per-format checks; the rest of container persistence is review only. Panel tests: `src/__tests__/webview/features/panelsInsert.test.ts`, `src/__tests__/utils/sharedTableOpsPanels.test.ts`, `src/__tests__/features/exportStyles.panelsTable.test.ts` and the Playwright panels harness; the decoration invariant is review only. <!-- lint-docs-ignore -->

Jest: `src/__tests__/webview/ui/uiEmbedCard.test.ts`, `embedCardRenderers.test.ts`, `mermaid-split-editor.test.ts`, `src/__tests__/integration/embedCardRoundTrip.test.ts` and `codeTocCardRoundTrip.test.ts` (byte-identical Markdown), `src/__tests__/webview/panels/bpmnPanel.test.tsx`, `excalidrawFileMode.test.tsx`, `src/__tests__/editor/diagramCustomEditors.test.ts`. Playwright: `embed-card.spec.ts`, `excalidraw.spec.ts`, `pdf-panel.spec.ts`. <!-- lint-docs-ignore -->

## Why

Fire-and-forget writes could not report failure, let Markdown report "saved" before sidecars flushed and made multi-container documents slow to open; splitting a read-only broker from an editable draft registry lets read-only renderers reuse loading and watching without editable-file semantics. An earlier panels design built a custom `panelsGrid`/`panelsRow`/`panel` node family that lost every table feature and carried a data-loss bug in its title handling; reusing the table gives insert, delete, move, resize and Markdown round-tripping for free. Each embed previously had its own header, states and save behaviour, Mermaid editing left the editor, and BPMN reloaded on every change while its preview generation flashed a visible tab; one card, VS Code's own document model for files, and a library mode for bundles that need a real DOM remove those inconsistencies without new bundles or CSP changes.

## Consequences

- One acknowledged protocol covers text and binary sidecars.
- Existing tables are unaffected because the default is `"table"`. Files viewed outside this editor show the `:name:` shortcode as literal text. Reorder UI stays button-based; NodeView-only chrome must be injected on export.
- Rendering BPMN previews on the host is impossible because bpmn-js needs a real DOM to measure labels, and a separate preview bundle would duplicate the bpmn-js payload and need another esbuild entry.

## Alternatives rejected

- Custom `panelsGrid`/`panelsRow`/`panel` node family: parallel to the table system, unshippable in testing.
- Icon and title as `hardBreak`-delimited text in the first paragraph: broke once a cell's first block became a list.
- Rendering BPMN previews on the host, or a separate preview bundle: see Consequences.
