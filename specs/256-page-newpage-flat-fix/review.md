# Review: page-newpage-flat-fix

- Scope: staged diff vs base `fee0b7d` (17 files at first commit `9f14c71`), spec/plan 256, callers via `rg`, changed tests.
- Reviewer: bounded fresh subagent (flow-review, mandatory for `src/shared/`), findings only, no implementation by reviewer.
- Evidence at review time: Jest 67 passed (pageView, pageViewExport, round-trip fixture), Electron e2e 43-page-view passed with viewed flat screenshot, lint:specs OK.

## Findings and resolutions

| Severity | Finding | Resolution |
| --- | --- | --- |
| Medium-High | Editor used weaker `textContent` token test than export's structural test; marked token hidden in editor, literal in export, deletable wholesale | Fixed: plugin `isBreakNode` is now the same structural test (unmarked text children only); marked-token tests added in editor and export |
| Medium-High | Any selection covering a break was hijacked (select-all deleted only the break) | Fixed: only exact break selection handled; covering-selection test added |
| Medium | Backspace/Delete missed nested first/last blocks (blockquote/list/table) and blank placeholders, falling through to token-corrupting join | Fixed: edge-position descent into nested children, blank placeholders skipped; blockquote-boundary test added |
| Medium | Page-by-page export walks reset diagram/linked-content asset counters, reissuing asset ids on later pages | Fixed: counters live on `WalkContext` and are reused across page walks |
| Low-Medium | Backspace at document start silently deleted invisible leading break | Fixed: breaks with no content before them are not deleted by boundary keys; test added |
| Low | Modifier keys not excluded (Ctrl/Cmd+Backspace deleted break) | Fixed: ctrl/meta/alt/composing guard |
| Low | Break-only document exported literal token | Fixed: returns empty HTML; test added |
| Low | Test gaps: marked token, covering selection, nested boundary, leading break, page-view-off token export | Tests added for each; e2e empty-page/radius assertions deferred (fixture has no empty page; Jest covers empty-page DOM) |
| Low | `hr` test variable now meant page break | Renamed to `brk` |

## Residual risk

- Content cards inside a page (code, embeds) keep their own styling; page/break/empty-page surfaces are flat (FR-005 scope).
- No slash/block insert command for page breaks (typing the token; spec residual).
- Full gate on merged tree is the final check (T008).
