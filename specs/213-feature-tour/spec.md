# Feature Specification: feature-tour

**Spec**: `213-feature-tour`
**Mockup**: `(manual)`
**Created**: 2026-12-23
**Status**: Implemented (2026-12-23)
**Workflow**: spec-kit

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

- **Goal**: Turn `samples/feature-tour` into a guided, neatly organised tour of Flow, make image-style `![]()` links render linked diagram files in notes, and add a **Flow: Open feature tour** command that opens a copy of the tour workspace in a new IDE window.
- **Scope**: Restructure `samples/feature-tour` into numbered chapter folders (`01_writing` through `05_outlines`) with numbered docs and per-chapter `media/` folders; rewrite `README.md` as a guide to the app, formats and drawings and add `CREDITS.md`; replace demo samples with real open-licensed Word, PowerPoint, PDF and Excel files and polished diagram/form/outline examples; extend linked-content parsing/serialisation and renderers for `![]()` diagram files (`.mmd`, `.d2`, `.dot`, `.gv`, plus existing `.excalidraw`, `.bpmn`, `.dmn`, `.form`, `.ofk`); make BPMN/DMN cached previews UTF-8 safe; add the `flow.openFeatureTour` command, VSIX allow rule, package NLS entry, root README mention and tests.
- **Assumptions / exclusions**: Owner confirmed adding the command, named chapter folders, real documents from the web, and making `![]()` work for linked diagram files. Real documents keep their original licences and sources in `CREDITS.md`. The command copies missing files into a versioned `globalStorageUri` folder and never overwrites user edits. No Flow Home or walkthrough entry for the tour; no change to other formats; no editing UI for the real office documents.
- **Confirmed paraphrase**: Organise `samples/feature-tour` into numbered chapter folders with numbered notes, a clean `README.md` that guides users through the application, supported formats and drawings, real deck/brochure/complex Word document/Excel workbook from the internet, excellent diagram examples, raw diagramming files in `media/` folders linked from notes with `![]()`; also add the in-product **Open feature tour** command, use numbered chapter structure, download real documents, and make `![]()` work for linked diagram files.

## Approaches considered

- **Option 1**: Keep fenced diagram blocks in notes and duplicate media sources. Rejected: the tour should exercise linked media files and `![]()` as requested.
- **Option 2**: Make `![]()` work only for existing linked renderers and leave `.mmd`/`.d2`/`.dot`/`.gv` as code fences or plain links. Rejected: raw `.mmd` and `.d2` files should embed with the same `![]()` syntax.
- **Option 3**: Extend `LinkedContentExternalParser` to accept standalone image-style links, preserve `linkStyle` for byte-identical saves, register linked renderers for Mermaid and CLI formats, and render them through the shared embed card. Chosen because it reuses existing linked-content, Mermaid and CLI render paths and keeps save fidelity.
- **Tour delivery option**: Ship `samples/feature-tour/**` through a `.vscodeignore` allow rule, then copy missing files into a per-version folder under `globalStorageUri` and call `vscode.openFolder` with `forceNewWindow: true`. Chosen over embedding the tour in code; edits survive repeated runs and updates get a fresh version folder.

## Problem

The existing `samples/feature-tour` folder is a flat dump of demo files: generic `sample.*` names, placeholder documents (a tiny synthetic deck, PDF, DOCX and workbook), toy diagrams, and a `STRESS_TEST_DOC.md` written as a stress fixture. Users cannot use it as a guided tour, `![]()` produces broken images for diagram files, and there is no in-product way to open the tour.

## User scenarios

- As a new Flow user, I want to open **Flow: Open feature tour** and read a clean guide with numbered chapters so I can discover the editor, drawings, documents, forms and outlines in a sensible order.
- As a user reading a note, I want to write `![Order pipeline](media/pipeline.mmd)` or `![Process](media/process.bpmn)` and see the rendered diagram card so my source files stay in `media/` and the note stays clean.
- As a user interested in real documents, I want the Office chapter to open genuine Word, PowerPoint, PDF and Excel files so I can judge Flow's viewers on realistic content.
- As a user editing a linked diagram, I want to open its source file or editor, then save without Flow rewriting my untouched note.

## Requirements

- **FR-001**: `samples/feature-tour` is reorganised into numbered chapter folders (`01_writing`, `02_diagrams`, `03_office`, `04_forms`, `05_outlines`) with numbered notes inside and each chapter's raw files under its `media/` folder.
- **FR-002**: The tour's `README.md` is a clean guide to Flow, its supported formats and drawing approaches, with a tour map and working links; `CREDITS.md` records the source, author and licence of downloaded documents.
- **FR-003**: The Office chapter contains real open-licensed/public-domain documents: UK DfE Projects Information Standard (DOCX), Adrian Cockcroft's Mapping Your Stack (PPTX), the NPS Yosemite brochure (PDF) and the GROW evaluation framework workbook (XLSX), all opening in their Flow surfaces.
- **FR-004**: Diagram examples are realistic, polished sources stored in chapter `media/` folders: Mermaid (`.mmd`), OpenFlowKit (`.ofk` + `.openflow.json`), BPMN, DMN, Excalidraw, D2, Graphviz (`.dot`, `.gv`) and Draw.io (`.drawio.svg`, `.drawio`); form and HTML outline examples live in their chapter media folders.
- **FR-005**: A standalone image-style link `![name](path.ext)` to a registered linked-content format parses as the same linked-content card as `[name](path.ext)`, and the note's original image or link syntax round-trips unchanged on save.
- **FR-006**: Linked `.mmd`, `.d2`, `.dot` and `.gv` files render previews through the shared embed card (Mermaid renderer and CLI renderer; `.gv` resolves to the DOT renderer) and expose open-source/source-file actions; BPMN/DMN cached previews encode non-Latin1 SVG safely; CLI diagram linked cards use a full-width layout so their images are visible.
- **FR-007**: `flow.openFeatureTour` is declared, registered, exposed as **Flow: Open feature tour** in the Command Palette, ships `samples/feature-tour/**` in the VSIX, copies missing tour files into `globalStorageUri/feature-tour/<version>` without overwriting edits, and opens that folder with `vscode.openFolder` (`forceNewWindow: true`).
- **FR-008**: Focused unit/integration tests, updated CLI and packaging architecture tests, and the rewritten `40-feature-tour.spec.ts` E2E prove the tour content, `![]()` embeds, real document viewers and outlines; `npm run gate` is green.

## Clarifications

- Owner chose to also add the in-product **Open Tour** command, numbered chapter folders with numbered docs inside, real documents from the web, and making `![]()` work for linked diagram files.

## Acceptance criteria

- **AC-001** (FR-001, FR-002, FR-004): The tour tree has only numbered chapter folders and numbered docs, every local Markdown link resolves, `README.md` contains the tour map and supported-formats guide, and `CREDITS.md` lists all four real documents.
- **AC-002** (FR-003): `01_projects_information_standard.docx`, `02_mapping_your_stack.pptx`, `03_yosemite_brochure.pdf` and `04_grow_evaluation_framework.xlsx` open in the Office/PDF/Spreadsheet surfaces in `40-feature-tour.spec.ts` with the expected page/slide counts and navigation.
- **AC-003** (FR-004): Each diagram docs file embeds its chapter media file with `![]()` and the E2E asserts linked diagram cards render SVG/preview (Mermaid, OFK, BPMN, DMN, Excalidraw, D2, Graphviz, Draw.io), the form renders live, and the CSV spreadsheet block is visible.
- **AC-004** (FR-005): `linkedContentExternalParser.test.ts`, `linkedContentRoundTrip.test.ts` and the E2E prove standalone `![]()` diagram links become linked-content nodes with `linkStyle: "image"`, `[name](path)` stays `linkStyle: "link"`, and saving untouched notes is byte-identical.
- **AC-005** (FR-006): `bpmnNode.test.ts` round-trips a non-Latin1 preview SVG; `linkedMermaidCliRenderers.test.ts` verifies `.mmd`/`.d2`/`.dot`/`.gv` registry mapping, preview cards and OPEN_FILE_LINK action; E2E sees BPMN/DMN/D2/DOT linked previews.
- **AC-006** (FR-007): `featureTour.test.ts` proves registration, copy-missing-no-overwrite, versioned destination and `vscode.openFolder` new-window call; `packaging.test.ts` asserts the `!samples/feature-tour/**` allow rule; `commandContributions.test.ts` passes for the new palette command.
- **AC-007** (FR-008): `cli.test.ts` indexes the nested `.markdown` and `.htm` tour files; all three `40-feature-tour.spec.ts` tests pass; `npm run lint:all`, Jest, smoke and visual checks in `npm run gate` are green.

## Out of scope

- Adding a Flow Home card or Get Started walkthrough step for the tour.
- Adding inline linked renderers for other file types beyond `.mmd`, `.d2`, `.dot`, `.gv` and the existing formats.
- Editing or converting the downloaded office documents; they are read-only examples.
- Building an offline fallback for D2/Graphviz CLIs (missing-CLI download/check-again states remain).

## Testing

- Layer: Jest unit/integration (`bpmnNode`, `linkedContentExternalParser`, `linkedContentRoundTrip`, `linkedMermaidCliRenderers`, `featureTour`, CLI, architecture packaging/command tests), CLI Jest `cli.test.ts`, and Playwright E2E `40-feature-tour.spec.ts`.
- Proof: `npx jest src/__tests__/bpmnNode.test.ts src/__tests__/linkedContentExternalParser.test.ts src/__tests__/integration/linkedContentRoundTrip.test.ts src/__tests__/extensions/contentRenderers/linkedMermaidCliRenderers.test.ts src/__tests__/features/featureTour.test.ts src/__tests__/cli/cli.test.ts src/__tests__/architecture/packaging.test.ts src/__tests__/architecture/commandContributions.test.ts`; `npx playwright test --config playwright.e2e.config.ts src/__tests__/e2e/40-feature-tour.spec.ts`.
- `npm run gate`.

## Files

| File | Role |
| --- | --- |
| `samples/feature-tour/**` | Restructured tour guide, chapter notes, real documents and diagram/form/outline media |
| `src/webview/extensions/linkedContentExternalParser.ts` | Accept standalone `![]()` diagram links and record image syntax |
| `src/webview/extensions/LinkedContentNode.ts` | Preserve `linkStyle` and serialise image-style external links |
| `src/webview/extensions/contentRenderers/index.ts`, `types.ts` | Register extra extensions (`.gv`) for linked renderers |
| `src/webview/extensions/contentRenderers/mermaidRenderer.ts` | Linked `.mmd` Mermaid preview card renderer |
| `src/webview/extensions/contentRenderers/cliDiagramRenderer.ts` | Linked `.d2`/`.dot`/`.gv` CLI preview card renderers |
| `src/webview/extensions/mermaid.ts` | Export Mermaid render/mount helpers for the linked renderer |
| `src/webview/core/editorExtensions.ts` | Register the new linked renderers |
| `src/webview/extensions/bpmn.ts` | UTF-8 safe base64 preview comment codec (shared with DMN) |
| `src/webview/extensions/linkedContent.css` | Full-width layout for linked CLI diagram cards |
| `src/features/featureTour.ts`, `src/features/activation/commands.ts`, `src/extension.ts` | `flow.openFeatureTour` command, copying and new-window open |
| `package.json`, `package.nls.json`, `.vscodeignore`, `README.md` | Command contribution, title, VSIX allow rule and docs |
| `src/__tests__/**`, `specs/213-feature-tour/**` | Unit, CLI, packaging, E2E tests and feature spec artifacts |
