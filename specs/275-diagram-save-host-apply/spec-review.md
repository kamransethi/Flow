# Spec review — 275 diagram-save-host-apply

- **Spec**: specs/275-diagram-save-host-apply
- **Verdict**: pass
- **Reviewer**: flow-spec-reviewer
- **Model**: openrouter/~z-ai/glm-flash-latest

Reviewed against `develop` HEAD `b6e9382b`. Advisory only; does not block the gate.

## Verified points

- FR→AC→task coverage is complete: FR-001..FR-006 each map to AC-001..AC-006 (spec.md:53-71), and T001-T006 cover every FR/AC with all tasks checked before `Status: Implemented` (tasks.md:7-15).
- Implementation matches the spec's chosen approach: `applyFenceContent` runs a guarded `WorkspaceEdit` inside `enqueueDocumentEdit` (`src/editor/diagramFenceApply.ts:29-103`); guard = format + ordinal + original body via `findFenceForEdit` (`src/shared/fenceLocate.ts`), with refusal messages and no edit applied on mismatch.
- FR-004: per-host in-flight guard (`applying`, `src/editor/handlers/excalidrawHandler.ts:94,114`; `src/editor/modelerPanel.ts:160`) plus queue serialization test `diagramFenceApply.test.ts:214`; panel disposes only on `result.ok` (excalidrawHandler.ts:138-141, modelerPanel.ts:173-176). <!-- lint-docs-ignore -->
- FR-005: failure posts `*_PANEL_SAVE_RESULT` with `ok:false` and keeps the panel open (`excalidrawHandler.ts:164-181`, `modelerPanel.ts:199-217`); React tests assert `role="alert"` for both panels (`excalidrawApplyError.test.tsx:111`, `bpmnPanel.test.tsx:302-320`).
- FR-006: block panels open `ViewColumn.Active`, Mermaid conversion keeps `Beside` (`excalidrawHandler.ts:99-101`); external Flow files open via `vscode.openWith` + `graphEditorViewTypeFor` in Active (`linkNavigation.ts:137-145`); external cards route through `OPEN_FILE_LINK` (`linkedContentOpen.ts:19-22`).
- AC-003 tests exist: `markdownCode.test.ts:184` (`findFenceForEdit (spec 275)`) and refusal/no-applyEdit cases in `diagramFenceApply.test.ts:128-201`.

## Findings

- **Medium — spec.md:82**: the Testing "Proof" command names two test files that do not exist: `src/__tests__/shared/markdownCodeRanges.test.ts` (actual: `markdownCode.test.ts`) and `src/__tests__/webview/panels/diagramPanelApplyError.test.tsx` (actual: `excalidrawApplyError.test.tsx`; modeler-side React coverage lives in `bpmnPanel.test.tsx`). Running the documented `npm test -- …` line as written fails with "No tests found", so the spec's evidence trail for AC-003/AC-005 is not reproducible verbatim. The real suites exist and cover the claims; fix the two paths next time the spec is touched. <!-- lint-docs-ignore -->
- **Low — spec.md:85-104**: the Files table omits two files central to the change and inspected by the code review (`review.md:9`): `src/webview/extensions/linkedContentOpen.ts` (external/inline routing + ordinal origin) and `src/shared/diagramFenceOrigin.ts` (shared origin type used by `diagramFenceApply.ts:9`). Traceability doc gap only.
- **Low — spec.md:70 / AC-005**: wording says "React panel tests" (plural) which is satisfied, but only via a test file named for BPMN (`bpmnPanel.test.tsx`) rather than a spec-named file — same root cause as the Medium finding; naming the actual files would remove ambiguity.

## Residual risk

- Gate-green claim (checklist.md:7) not independently re-run in this review (read-only session); prior evidence in `review.md:22` (909 suites / 9976 tests) and the committed `review.md` accepted instead.
- Known deferred item stands: repeat Apply clicks while a host edit is in flight are ignored by the host guard rather than disabled in the panel UI (`review.md:18`); no data loss, minor UX polish.
- Host edit while the note webview is visibly open beside the panel reaches the webview's external-update/review path — unchanged by design (`plan.md:28`).
- `lint:specs` did not flag the two stale test paths in the Testing section; the doc lint evidently does not verify test-file paths, so similar drift can recur in other specs.
