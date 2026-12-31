# Tasks: diagram-save-host-apply

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Add ranged fence parsing/locator in `src/shared/markdownCodeRanges.ts` with tests for ordinal, moved body, ambiguity and refusals (FR-003, AC-003).
- [x] T002 Add host `applyFenceContent` using `enqueueDocumentEdit` + `WorkspaceEdit`; test success, changed/missing fence, rejected edit and queued concurrency (FR-002, FR-003, FR-004, AC-002..AC-004).
- [x] T003 Route external linked cards to Flow file editors via `openFileLinkTarget`/`graphEditorViewTypeFor` and pass inline fence origin from `LinkedContentNode` (FR-001, FR-006, AC-001).
- [x] T004 Update drawing + modeler handlers/panels to apply host-side in active column, reply `{ok:false,error}` and keep panel open on failure; Mermaid conversion stays beside (FR-002, FR-004, FR-005, FR-006, AC-002, AC-004..AC-006).
- [x] T005 Add panel apply-error status in `ExcalidrawApp` and `ModelerPanel` with React tests (FR-005, AC-005).

## Phase 2: Verification

- [x] T006 Run focused Jest suites and `npm run gate`; update spec tasks and evidence (FR-001..FR-006, AC-001..AC-006).
