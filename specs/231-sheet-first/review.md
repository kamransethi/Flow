# Independent review — sheet-first (spec 231)

**Reviewed diff**: `ae74fe4..676f6a1` on branch `sheet-first` (base `ae74fe4`, implementation commit `676f6a1`).
**Fix commit**: `74f7663` (`fix(sheet): address review findings for sheet MVP (spec 231)`).
**Reviewer**: single bounded fresh general subagent (review only; no edits, no nested agents, call cap ~35).
**Files inspected**: diff plus `specs/231-sheet-first/{spec,plan,tasks,verification}.md`, `docs/adr/0039-typed-properties-ephemeral-sheet.md`, and connected implementation files (`indexer.ts`, `graphJsonCodec.ts`, `database.ts`, `sheetStore.ts`, `sheetWrite.ts`, `sheetHandler.ts`, `sheetSnapshot.ts`, `SheetApp.tsx`, `sheetModel.ts`, `sheetModelBuilder.ts`).

## Findings and resolutions

| # | Severity | Finding | Resolution |
| --- | --- | --- | --- |
| 1 | High | `sheetWrite.ts:103` + handler passed lowercased `column.key` to case-sensitive `editFrontmatterField`; capitalized keys (`Status:`) would get a duplicate lowercase key appended. | Fixed in `74f7663`: `existingKeySpelling` resolves the existing top-level key spelling (quoted/plain via shared parser) before editing; regression test covers capitalized Status/Priority and asserts a single key line. |
| 2 | High | `sheetHandler.ts:113-121,247-251` + `sheetWrite.ts:94-100`: missing/non-finite `expectedMtime` normalized to 0 then skipped the guard, letting a malformed webview message or failed stat write unguarded. | Fixed in `74f7663`: writer and restore require a finite positive `expectedMtime` and return a conflict stop otherwise; controller passes the parsed value through; tests cover missing/zero/NaN/negative. |
| 3 | Medium | `SheetApp.tsx:315-342`: window keydown listener could hijack Enter/F2 on focused toolbar controls. | Fixed in `74f7663`: ignore events from interactive controls outside the overlay; Playwright keyboard test presses Enter on a preset button and asserts activation. |
| 4 | Low | Text cells starting `=` parsed as formulas in the read-only grid. | Fixed in `74f7663`: text inputs starting `=` are prefixed with `'` so IronCalc renders them as text (verified with IronCalc node model). |
| 5 | Low | Snapshot CSV could carry formula-leading cells into Excel. | Fixed in `74f7663`: `safeCsvCell` prefixes `= + - @ tab CR` cells with `'`; test added. |
| 6 | Low | Grid pointer-up opened the selected Title note on scrollbar/non-cell clicks. | Fixed in `74f7663`: pointer-up requires a target inside `.ic-worksheet-sheet-container` and outside the overlay. |
| 7 | Low | `cellsUpdated` counted no-op writes; read-only attempts counted as invalid values. | `cellsUpdated` now counts only changed writes in `74f7663`; read-only/derived attempts intentionally stay reported as invalid-and-reverted (no bytes written). |
| 8 | Low | Host snapshot does synchronous `fs.statSync` per note; 10k harness evidence is generated in-page. | Accepted for MVP: harness 10k generation ~495 ms; host stat cost remains a profiling follow-up before paging/large vaults. Recorded in verification residual risk. |
| 9 | Low | Column kind/options inferred from first non-null cell; one numeric Status dropped options. | Fixed in `74f7663`: default Status/Priority/Due/Owner keep their fixed kinds/options; only `blocked_by` infers array/string. Tests added. |
| 10 | Low | `frontmatterKeys.ts` approximate mapping: comments extend previous key, quoted colon keys, trimmed multi-line raw. | Partially fixed in `74f7663`: quoted keys with colons parsed correctly and comment-only lines no longer inherit property keys; multi-line raw stays line-trimmed (typed value exact), documented in verification. |

## Tests run after fixes

- `npm test -- src/__tests__/core/graph/sheetTypedProperties.test.ts src/__tests__/core/graph/sheetWrite.test.ts src/__tests__/shared/sheetModel.test.ts src/__tests__/editor/handlers/sheetHandler.test.ts src/__tests__/editor/handlers/settings/sheetIdentity.test.ts` — 36 passed.
- `npx playwright test src/__tests__/playwright/sheet-panel.spec.ts` — 12 passed (includes 10k timing and keyboard/toolbar focus test).
- TypeScript typecheck + staged ESLint/design-token/architecture/encoding pre-commit checks passed.

## Residual risk

No Critical/High findings remain after `74f7663`. Remaining risk is low: host-side synchronous stats for very large on-disk vaults, read-only rejection counted in invalid summary wording, and trimmed multi-line raw display text. Full gate and `feature:finish` follow this review artifact.
