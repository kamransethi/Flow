# 2026-12-31 - diagram save host apply (spec 275)

Fixed silent loss from diagram/drawing editors when the Markdown webview was disposed. External `![]()` links now open the real Flow file editor in the active column (file is source of truth; watcher refreshes the preview), while inline drawing/BPMN/DMN/Form fences are applied by the extension host to the note `TextDocument` through `enqueueDocumentEdit` + `WorkspaceEdit`. Fence targeting is guarded by format + ordinal + original body; changed/missing/ambiguous targets refuse instead of overwriting. Panels open full-width and show an alert error status (and stay open with edits) when application fails; Mermaid conversion keeps its beside webview round trip.

## Decisions

- No embed restriction needed: guarded queued host writes make inline heavy formats safe; external files use their existing native editors.
- Apply marks the note dirty (normal save/auto-save); panel disposes only after a successful host apply.
- Shared fence ranges/preview codecs live in `src/shared`; host helper is `src/editor/diagramFenceApply.ts`.

## Verification

- Focused Jest suites (new + updated) green; full Jest green with `GIT_CONFIG_NOSYSTEM=1` (909 suites, 9976 tests).
- Re-ran `acceptance:verify` for specs 188, 201 and 215 after production-surface edits (Playwright checks green).
- Gate to be run on the committed HEAD before `feature:finish`.

## Residual / next

- Host edit while the note webview stays visibly open beside the panel still enters the webview's external-update/review path; normal full-width flow disposes the note webview so it reloads cleanly from the TextDocument.
- `/canvas` file creation and non-diagram panels keep their existing beside flows.
