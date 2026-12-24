# Implementation Plan: feature-tour

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-23

## Approach

- Rebuild `samples/feature-tour` as numbered chapter folders with numbered notes and per-chapter `media/` files; use real open-licensed documents for Office and original realistic source files for diagrams, forms and outlines.
- Reuse linked-content infrastructure for image-style diagram links: extend the external parser for `![]()` and preserve `linkStyle` through `LinkedContentNode` markdown serialization; register Mermaid and CLI linked renderers through the existing content renderer registry and embed card.
- Reuse `renderMermaidSource`/`mountMermaidSvg` for `.mmd` previews and the existing CLI render client/error model for `.d2`/`.dot`/`.gv`; fix the shared BPMN/DMN preview comment codec to encode UTF-8 base64 and give linked CLI cards a full-width wrapper.
- Add the host command using existing command/activator patterns: ship the tour with a `.vscodeignore` allow rule, copy missing files into a versioned `globalStorageUri` folder, and call `vscode.openFolder` with `forceNewWindow: true`.
- Update the feature-tour E2E, CLI index test and packaging architecture test to the new file paths and real-document expectations.

## Architecture and contracts

- Webview-only parser attribute (`linkStyle`) on the existing `linkedContent` node; markdown round-trip stays `[name](path)` / `![name](path)`; no new message types or host state.
- `ContentRenderer.fileExtensions` optional alias registers `.gv` alongside `.dot` for the existing DOT format; renderer `format` ids (`mermaid`, `d2`, `dot`) reuse generated diagram registry ids and `EmbedType`.
- Host command copies bundled files with Node `fs` under `globalStorageUri`; package shipping is controlled by `.vscodeignore`; command registration follows the existing `FeatureActivator` order and palette contribution contract.

## Files and layers

- Content: `samples/feature-tour/{README.md,CREDITS.md,01_writing,02_diagrams,03_office,04_forms,05_outlines}/...`.
- Webview: `src/webview/extensions/linkedContentExternalParser.ts`, `LinkedContentNode.ts`, `contentRenderers/{types,index,mermaidRenderer,cliDiagramRenderer}.ts`, `mermaid.ts`, `bpmn.ts`, `linkedContent.css`, `src/webview/core/editorExtensions.ts`.
- Host: `src/features/featureTour.ts`, `src/features/activation/commands.ts`, `src/extension.ts`, `package.json`, `package.nls.json`, `.vscodeignore`, `README.md`.
- Tests: `src/__tests__/linkedContentExternalParser.test.ts`, `src/__tests__/integration/linkedContentRoundTrip.test.ts`, `src/__tests__/extensions/contentRenderers/linkedMermaidCliRenderers.test.ts`, `src/__tests__/bpmnNode.test.ts`, `src/__tests__/features/featureTour.test.ts`, `src/__tests__/extension.activatorOrder.test.ts`, `src/__tests__/architecture/packaging.test.ts`, `src/__tests__/cli/cli.test.ts`, `src/__tests__/e2e/40-feature-tour.spec.ts`.

## Risks and out of scope

- Risk: real DOCX/PPTX/PDF/XLSX viewer support depends on the file features; the E2E opens each chosen file and checks page/slide/navigation surfaces, with alternative open-licensed files as fallback if a viewer fails.
- Risk: D2/Graphviz needs CLIs on `PATH`; linked cards keep the existing ready/error card behavior and E2E accepts either state with the download/retry error UI.
- Out of scope: Flow Home/walkthrough entries for the tour; editing UI for real office files; linked renderers beyond Mermaid/CLI plus existing formats.
