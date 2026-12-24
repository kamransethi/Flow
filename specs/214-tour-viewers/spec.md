# Feature Specification: tour-viewers

**Spec**: `214-tour-viewers`
**Mockup**: `(manual)`
**Created**: 2026-12-24
**Status**: In progress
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

- **Goal**: Move the feature tour out of Flow into the public repo `kamransethi/flow-feature-tour`, make `Flow: Open feature tour` download and open it in a new window, and make Markdown link semantics strict: `[]()` always links, `![]()` previews every supported format inline through real Flow viewers with one shared header, one resizable side-by-side source editor for code diagrams, and one presentation stage across Markdown, PPTX and HTML slides.
- **Scope**: tour download/cache/fallback and command entry; removal of `samples/feature-tour`; strict link parsing and save fidelity; shared viewer header and standard actions; inline viewers for Word, PowerPoint, PDF, HTML/HTM, XLSX/CSV/TSV, Mermaid, D2, DOT/GV, Excalidraw, BPMN, DMN, Form, OFK and `.openflow.json`; resizable source/preview split for code-based diagrams; shared presentation stage for Markdown presentation, PPTX Present mode and HTML slides; public repo README.
- **Assumptions / exclusions**: every run downloads the `main` archive fresh into `globalStorageUri/feature-tour` and replaces it (edits are overwritten); offline opens the last successful download or shows an error with Retry and the repo link; no tag pinning, no bundled copy, no Draw.io XML viewer, no editing inside inline document viewers; code-based diagram source editing stays inline side-by-side while PDF/Office/HTML/table inline viewers are view-only (tables read-only grid); `About Flow` lives in the editor `⋯` menu, so the tour item sits directly above it there.
- **Confirmed paraphrase**: `Flow: Open feature tour` above `About Flow` plus Command Palette; fresh download of `main` from `https://github.com/kamransethi/flow-feature-tour` into global storage, new window; offline uses last download else error with Retry; `[text](file)` is always a link; standalone `![alt](file)` previews every supported format inline (Word, PowerPoint, PDF, HTML/HTM, XLSX/CSV/TSV read-only grid, Mermaid, D2, DOT/GV, Excalidraw, BPMN, DMN, Form, OFK, `.openflow.json`), unsupported degrades to a link; inline in a sentence degrades to a link; normal image extensions stay images; shared header on both tabs and inline blocks with Copy link, Reveal in Explorer/Finder, Open on GitHub (remote, or `kamransethi/flow-feature-tour` `main` for downloaded tour files) and Open in tab; inline viewers reuse real Flow viewer cores; code diagrams get a resizable side-by-side source editor + live preview; HTML inline follows the PPTX slide design and Markdown presentation, PPTX Present mode and HTML outline share one presentation stage; tests use the sibling `../flow-feature-tour` with `FLOW_FEATURE_TOUR_ROOT` override; public repo README updated and pushed; `samples/feature-tour` removed from Flow.

## Approaches considered

- **Tour delivery — download archive to global storage**: fetch the GitHub `main` zip (the `github.com` archive URL, falling back to `codeload` inside one hard 60 s in-process deadline), extract with the existing `jszip` dependency into a sibling staging folder, then swap folders so a failed download can never destroy the last good copy. Chosen over bundling a copy in the VSIX (stale tour, larger VSIX) and over a `git clone` (requires git and credentials).
- **Command entry — reuse the editor `⋯` menu metadata**: add `app.featureTour` beside `app.about` in `src/shared/editorCommandMeta.ts`, register in `appCommands.ts` and post one typed message handled by the UI handler that runs the existing command. Chosen over a second VS Code menu system (inconsistent with editor chrome).
- **Link rules — one parser gate**: `linkedContentExternalParser` accepts only standalone `![]()` for previewable extensions; `[]()` never reaches the linked-content container. `.xlsx`/`.csv`/`.tsv` become image-syntax previews through the existing spreadsheet renderer; unsupported `![]()` renders as a link while keeping image syntax on save.
- **Shared viewer UI — extend the existing panel shell**: add standard header actions to `PanelShell`/`createPanelShell` and share one header contract with inline blocks; mount the real viewer cores from shared modules and keep heavy viewer engines out of `webview.js` (release 4.5 MB of a 5.0 MB budget; `office-panel` alone is 3.7 MB) by loading them on demand. Chosen over a second header component or static thumbnail cards.
- **Presentation — one shared stage**: extract the Markdown presentation overlay controls into a shared controller consumed by Markdown presentation, PPTX Present mode and the HTML slide view instead of the copied `OfficePresentation` overlay. Chosen over aligning styles by hand in three places.

## Problem

The tour was bundled inside Flow and has now moved to a public repo; running the command still copies a stale bundled folder into a versioned directory, and there is no menu entry above `About Flow`. In notes, a standalone `[name](file.mmd)` turns into a preview card instead of a link, `![alt](file.docx)` is a broken Markdown image because only diagram formats have linked renderers, and each viewer builds its own header, presentation overlay and slide preview.

## User scenarios

- As a Flow user, I want to pick **Open feature tour** just above **About Flow** so the latest tour downloads and opens in a fresh IDE window.
- As an offline user, I want the last downloaded tour to open when the network is unavailable, or a clear error with Retry.
- As a note author, I want `[text](file)` to always be a link and `![alt](file)` to preview the document inline, or fall back to a link for unsupported types.
- As a viewer user, I want the same header actions (copy link, reveal, open on GitHub, open in tab) on every viewer tab and inline block.
- As a diagram author, I want to edit Mermaid, D2, Graphviz and OFK source beside its live preview in a resizable split.
- As a presenter, I want Markdown presentation, PPTX Present mode and HTML slides to share one presentation experience.

## Requirements

- **FR-001**: `flow.openFeatureTour` downloads the `main` archive of `https://github.com/kamransethi/flow-feature-tour` fresh on every run, validates archive paths, stages and replaces `globalStorageUri/feature-tour`, then opens it with `vscode.openFolder` (`forceNewWindow: true`); edits to the tour are overwritten next run.
- **FR-002**: The download and extraction run through `startLongRunningOperation`; a failed download/extraction leaves the previous cache untouched. The download has a hard 60 s deadline enforced in-process (timer race plus abort signal) and runs a transport ladder (unpatched Node fetch, VS Code's proxy-aware fetch, OS `curl`), each trying the GitHub archive URL then `codeload` with an equal share of the deadline, so one stalled network stack or host ends in the next transport or the Retry notification instead of hanging.
- **FR-003**: When the download fails, the last successful download opens if present; otherwise an error notification offers Retry and the public repo link.
- **FR-004**: `app.featureTour` (**Open feature tour**) appears directly above `app.about` in the editor `⋯` menu, posts a typed `OPEN_FEATURE_TOUR` message handled by the host router which runs the command; `Flow: Open feature tour` stays in the Command Palette.
- **FR-005**: `samples/feature-tour` is removed from the Flow repo, VSIX and docs; CLI, unit and E2E tests resolve the sibling `flow-feature-tour` repo, overridable with `FLOW_FEATURE_TOUR_ROOT`, and fail clearly when it is missing.
- **FR-006**: The public repo README and tour notes describe the download flow and the strict `[]()`/`![]()` rules; the update is committed and pushed to `main`.
- **FR-007**: `[text](file)` always renders as a Markdown link (including standalone lines and any target extension) and never becomes a preview block.
- **FR-008**: A standalone `![alt](file)` renders a preview block for `.docx`, `.pptx`, `.pdf`, `.html`, `.htm`, `.xlsx`, `.csv`, `.tsv`, `.mmd`, `.d2`, `.dot`, `.gv`, `.excalidraw`, `.bpmn`, `.dmn`, `.form`, `.ofk` and `.openflow.json`; unsupported extensions degrade to a plain link labelled with the alt text; image extensions (`.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.svg`, `.bmp`, `.ico`, `.avif`) stay images.
- **FR-009**: `![alt](file)` inside a sentence degrades to a link and preview blocks keep `![alt](path)` byte-identical on save.
- **FR-010**: All viewer tabs and inline `![]()` blocks share one header component/slot contract with standard actions — Copy link, Reveal in Explorer/Finder, Open on GitHub, Open in tab — plus the existing format slots (primary, zoom, fit, export, help, overflow, actions).
- **FR-011**: Open on GitHub resolves the git remote for files inside a GitHub repository and maps files in the downloaded tour cache to the matching path in `kamransethi/flow-feature-tour` on `main`; the action is hidden when no URL resolves.
- **FR-012**: Inline viewers reuse the real Flow viewer cores (Office, PDF, HTML outline, spreadsheet, Excalidraw, BPMN, DMN, Form, OFK, `.openflow.json`, Mermaid and CLI diagrams); Office/PDF/HTML inline are view-only (zoom, find, page/slide navigation), spreadsheet previews are read-only grids.
- **FR-013**: Code-based diagrams (Mermaid, D2, Graphviz DOT/GV, OFK) support inline source editing beside a live preview in one shared resizable side-by-side split with persisted ratio and keyboard-accessible divider.
- **FR-014**: Markdown presentation, PPTX Present mode and HTML outline slides consume one shared presentation stage (top bar, progress, hints, bottom dock, keyboard, Esc, fullscreen fallback).
- **FR-015**: HTML `![]()` inline preview uses the shared slide presentation design and navigation.
- **FR-016**: Unit/integration, Playwright/visual and E2E tests cover the tour download/menu, link rules, inline viewers, header actions and presentation stage; UI mockup and acceptance evidence cover the changed surfaces; `flow-review` runs for `src/shared/` changes and `npm run gate` is green.

## Clarifications

- **Owner answers (2026-12-24)**: fresh download each run (replaces cache); always latest `main`; full interactive header on both tabs and inline; Open on GitHub works for downloaded tour files by mapping to `kamransethi/flow-feature-tour` `main`; include `.openflow.json`; inline viewers are view-only; HTML inline follows the PPTX slide design and presentation is aligned across Markdown, PPTX and HTML; standalone block only; sibling repo + `FLOW_FEATURE_TOUR_ROOT` override; public repo README updated and pushed; remove `samples/feature-tour` from Flow.

## Acceptance criteria

- **AC-001** (FR-001): `featureTour.test.ts` proves fresh download from the GitHub `main` archive URL with the `codeload` fallback URL, the unpatched Node fetch preferred over VS Code's patched fetch with fall-through to the next transport when it stalls, safe extraction, replacement of old contents, and `vscode.openFolder` with `forceNewWindow: true`.
- **AC-002** (FR-002): `featureTour.test.ts` proves a failed download or unsafe archive entry leaves the previous cache intact and reports through the long-running operation, every transport/host is tried before failing, and a stalled download (unsettled request or body ignoring abort) times out into the failure notification instead of hanging. Record: `specs/214-tour-viewers/debug.md`.
- **AC-003** (FR-003): `featureTour.test.ts` proves failure opens the last download when present and otherwise shows an error with Retry and the repo URL.
- **AC-004** (FR-004): `editorCommandMeta` (`app.featureTour` immediately before `app.about`), `appCommands.test.ts`, the UI handler test and `featureTour.test.ts` prove the menu wiring and command execution.
- **AC-005** (FR-005): `packaging.test.ts` has no feature-tour allow rule, CLI/E2E tests read the sibling repo through the resolver (env override honoured, clear failure when missing), and no tracked guidance links a missing `samples/feature-tour` path (`lint:docs`).
- **AC-006** (FR-006): the public repo README and notes no longer mention the bundled copy/`samples/feature-tour` path and describe the download flow; pushed to `main`.
- **AC-007** (FR-007): `linkedContentExternalParser.test.ts` and the round-trip test prove standalone `[name](file.mmd)` stays a link and never a linked-content node.
- **AC-008** (FR-008): parser/renderer tests prove each previewable extension yields a linked-content block from standalone `![]()`, unknown extensions yield a link, and image extensions stay images.
- **AC-009** (FR-009): inline `![alt](file)` in a sentence degrades to a link; linked-content round-trip keeps `![alt](path)`.
- **AC-010** (FR-010): Playwright/unit checks prove the shared header actions render on every viewer tab and inline block.
- **AC-011** (FR-011): unit tests prove the GitHub URL resolver handles a git remote, the downloaded tour cache mapping, and the hidden case.
- **AC-012** (FR-012): Playwright tests prove inline Word, PowerPoint, PDF, HTML, XLSX/CSV/TSV previews render view-only and tables are read-only.
- **AC-013** (FR-013): Playwright tests prove the resizable source/preview split for Mermaid, D2, Graphviz and OFK edits source and updates preview.
- **AC-014** (FR-014): Playwright tests prove the shared presentation stage behaviour for Markdown presentation, PPTX Present mode and HTML slides.
- **AC-015** (FR-015): Playwright tests prove HTML `![]()` uses the shared slide view with navigation.
- **AC-016** (FR-016): focused Jest/Playwright/E2E checks, `acceptance:verify` for the mockup checklist, `flow-review` record and `npm run gate` pass.

## Out of scope

- Pinning the tour to tags or bundles; shipping an offline copy of the tour in the VSIX.
- A Draw.io XML viewer; editing inside inline document viewers; editing inline `.openflow.json` canvas.
- Changes to unrelated viewer features beyond the shared header and presentation stage.

## Testing

- Layer: Jest (`featureTour`, `editorCommandMeta`, `appCommands`, `uiHandlers`, `linkedContentExternalParser`, `linkedContentRoundTrip`, packaging, CLI), Playwright/visual for viewer header, inline viewers and presentation, and E2E `40-feature-tour.spec.ts`.
- Proof: focused `npx jest` suites for each criterion, Playwright specs for the viewer surfaces, `npx playwright test --config playwright.e2e.config.ts src/__tests__/e2e/40-feature-tour.spec.ts`, `npm run acceptance:verify -- <checklist>`, `npm run lint:all`.
- `npm run gate`.
- Debug record for the 2026-12-24 stalled tour download: `specs/214-tour-viewers/debug.md`.

## Files

| File | Role |
| --- | --- |
| `src/features/featureTour.ts` | Download (Node fetch → VS Code fetch → curl ladder, GitHub archive URL + codeload fallback, hard deadline), safe extraction, cache replacement, fallback and new-window open |
| `src/shared/editorCommandMeta.ts`, `src/webview/core/appCommands.ts`, `src/shared/messageTypes.ts`, `src/editor/handlers/uiHandlers.ts` | `Open feature tour` menu entry and typed host message |
| `.vscodeignore`, `README.md`, `specs/213-feature-tour/spec.md` | Remove the samples allow rule and update tour references |
| `src/webview/extensions/linkedContentExternalParser.ts`, `customImage.ts`, `LinkedContentNode.ts`, `contentRenderers/documentRenderer.ts`, `contentRenderers/spreadsheetRenderer.ts`, `documentRenderer.css`, `src/webview/core/editorExtensions.ts`, `src/webview/utils/markdownLink.ts` | Strict `[]()`/`![]()` rules and new linked renderers |
| `src/__tests__/helpers/featureTourRepo.ts` | Sibling tour repo resolver with `FLOW_FEATURE_TOUR_ROOT` override |
| `src/__tests__/**`, `harness/checks/baselines/architecture-baseline.json` | Unit/integration/CLI/E2E tests and raised max-lines baselines |
| `src/webview/components/PanelShell.tsx`, `src/webview/core/uiDomPanels.ts`, viewer panels | Remaining Phase 3: shared header actions and inline viewer mounts |
| `src/webview/features/presentation.ts`, `office-panel/officePresentation.ts`, `html-outline-panel/**` | Remaining Phase 4: shared presentation stage |
