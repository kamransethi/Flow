# Spec review — 278-file-is-truth-apply-to-note

- **Spec**: specs/278-file-is-truth-apply-to-note
- **Verdict**: pass
- **Reviewer**: flow-spec-reviewer (ses_d32031687ffeR3jf3ULiZsA4pN re-review session cross-checked; this review by openrouter/~z-ai/glm-flash-latest)
- **Model**: openrouter/~z-ai/glm-flash-latest
- **Reviewed against**: develop HEAD `b6e9382b` (worktree uncommitted changes excluded per brief)

## Headline caveat

The implementation is **not on develop** — by the spec's own design (AC-005, spec.md:72: "no code from this worktree is landed"). On HEAD `b6e9382b` none of the following exist: `src/editor/blockSourceApply.ts`, `BlockEditorSourceMeta`/`BLOCK_APPLY_RESULT` in `src/shared/messageTypes.ts` (grep: no matches), `src/__tests__/editor/blockSourceApply.test.ts`, or E2E `src/__tests__/e2e/45-file-is-truth-apply-to-note.spec.ts` (glob: no files). `src/editor/handlers/spreadsheetHandler.ts:86` still opens Beside and `spreadsheetHandler.test.ts:57` still asserts it. So FR-001..FR-006 and AC-001..AC-004 are **unverifiable on develop**; only spec-level consistency could be checked. This matches the spec's declared state, not a spec defect. <!-- lint-docs-ignore -->

## Findings

| Severity | Location | Finding |
| --- | --- | --- |
| High | spec.md:8,52-58,92-97; plan.md:20-22 | Implementation code referenced by Surfaces/Files/plan is absent from develop HEAD (see caveat). Status "Implemented" is branch-only; develop readers cannot verify any FR. |
| Low | plan.md:23 | Artifacts said to live "under `specs/275-*`" — wrong folder; this spec is `specs/278-*` (275 is the separate, landed diagram-save-host-apply spec). The wildcard resolves, so `lint:docs` likely passes, but the pointer is wrong. |
| Low | checklist.md:7 | "npm run gate is green" is checked, but review.md:32 discloses two Jest timeout flakes that passed only in isolation. Honest disclosure in review.md, but the checklist claim is stronger than the evidence. |
| Low | FR-007 (spec.md:58) | No `278` handoff fragment or STATE.md entry found under `harness/state/` on develop (grep: no matches) — presumably branch-only like the code. |

## Verified points

- Traceability is complete: all 7 FRs map to AC-001..005; tasks T001–T007 cover every FR and AC and are checked (tasks.md:7-15).
- Plan names the test layer (Jest host unit/handler + real VS Code E2E) and touched files (plan.md:18-22).
- Assumptions/exclusions are explicit (spec.md:30,64,74-78), including the Mermaid→Drawing conversion carve-out.
- Claims checkable on develop hold: `excalidrawHandler.ts:101` opens non-conversion blocks at Active (Beside only for Mermaid conversion, matching the spec.md:64 exclusion), `modelerPanel.ts:145` is Active, and `src/editor/diagramFenceApply.ts` (spec 275 precursor) exists.
- "Distinct from" (spec.md:11) is accurate vs spec 275, which landed host-side fence writes without version/hash snapshot, external self-write, or one-step undo.
- Spec-folder hygiene: 4 evidence PNGs present, review.md carries full metadata (Base SHA, severity-graded findings with resolutions, residual risk), cost.md row present, all pre-existing Surfaces files exist.

## Residual risk

- Single-machine, branch-only implementation with no handoff or STATE trace on develop; worktree loss or drift loses the work silently. Pushing the branch (or landing it) is the real mitigation.
- Review.md residuals stand as recorded: external-write TOCTOU window between host pre-check and writer check; best-effort failed-save revert that does not save.
- E2E covers only the Form block journey; drawing/spreadsheet/BPMN/DMN rely on unit/handler tests plus acceptance regressions (review.md:38).
