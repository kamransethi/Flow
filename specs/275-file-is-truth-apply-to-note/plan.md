# Implementation Plan: file-is-truth-apply-to-note

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-31

## Approach

- Add one host module `src/editor/blockSourceApply.ts` owning open-time snapshot (document version, normalized content SHA-256, external revision), fenced-block body scanning, exact `WorkspaceEdit` inline apply with CRLF preservation, direct external write via exported `linkedContentHandler` helpers, format-specific saved-content composition, conflict/error result dispatch, and one-step Undo. <!-- lint-docs-ignore -->
- Pass block source metadata (mode, filePath, revision, raw sourceContent) from `LinkedContentNode` through each content renderer event into the existing OPEN_* messages; host handlers capture the snapshot and open panels at `ViewColumn.Active`.
- On panel save handlers call direct apply; success closes the panel and shows an Undo toast, conflict/error keeps the panel open and posts `blockApplyResult`, which panels render with shared `InlineError`.

## Architecture and contracts

- Host layer: `src/editor/blockSourceApply.ts` + handlers; reuses `computeLinkedFileRevision`, `resolveLinkedFilePath`, atomic writes and xlsx writer from `linkedContentHandler`. <!-- lint-docs-ignore -->
- Shared contracts: optional `BlockEditorSourceMeta` fields on OPEN_EXCALIDRAW_EDITOR / OPEN_SPREADSHEET_EDITOR / MODELER_OPEN; new host→webview `BLOCK_APPLY_RESULT` payload.
- Webview: `openEditor` carries metadata; panel apps listen for `BLOCK_APPLY_RESULT` and render existing `InlineError`. CSS only adds a flex body wrapper/error spacing for drawing/spreadsheet panels.

## Files and layers

- `src/editor/blockSourceApply.ts` (new), `linkedContentHandler.ts` direct writers — Jest `blockSourceApply.test.ts`. <!-- lint-docs-ignore -->
- `excalidrawHandler.ts`, `spreadsheetHandler.ts`, `modelerPanel.ts`, `modelerHandler.ts` — Jest handler tests + real VS Code E2E `45-file-is-truth-apply-to-note.spec.ts`. <!-- lint-docs-ignore -->
- `src/shared/*`, `src/webview/*` metadata/listeners — `typecheck`, `lint:all`, Jest webview extensions/panels, E2E.
- Spec/docs/changelog/handoff/branch proof under `specs/275-*` and `harness/state/*`.

## Risks and out of scope

- Mermaid→Drawing conversion keeps its old editor-webview replacement path (no drawing block exists before conversion).
- External non-text formats use their existing writer (`xlsxHost`); other binary formats are not block editor sidecars.
- Not merged to develop, not published, no version bump; no `.env`/`CREDENTIALS.env` reads.
