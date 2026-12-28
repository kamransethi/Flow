# Verification — sheet-first (spec 231)

**Date**: 2026-12-28
**Scope**: Implemented slices 1-4 with Kamran's approved D1-D5 recommendations. Notes/frontmatter remain the source of truth; no workbook is saved, no `.flow/people.yaml`, no credential file read, no publish/release.

## Focused checks run

| Check | Files / command | Result |
| --- | --- | --- |
| Typed properties, schema bump, legacy marker, unparseable marker, typed queries, property_key provenance/index, SQL+JSON round-trip | `npm test -- src/__tests__/core/graph/sheetTypedProperties.test.ts` | 7 passed |
| Surgical typed writer, one-line real Git diff, BOM/EOL/comments preserved, capitalized-key in-place edit, required mtime guard, invalid kind/option, stale mtime conflict, exact-byte undo, malformed/escape refusal | `npm test -- src/__tests__/core/graph/sheetWrite.test.ts` | 7 passed |
| Shared sheet model: columns, fixed Status options, six presets, identity matching, typed sort, validation, labelled snapshot CSV incl formula neutralization | `npm test -- src/__tests__/shared/sheetModel.test.ts` | 10 passed |
| Host controller: snapshot, derived/title rejection, mixed bulk summary, missing-mtime refusal, conflict/error/invalid counts, index refresh, undo conflict, export seam, open-note validation | `npm test -- src/__tests__/editor/handlers/sheetHandler.test.ts` | 8 passed |
| Identity setting registry/parity and Use Git name routing | `npm test -- src/__tests__/editor/handlers/settings/sheetIdentity.test.ts src/__tests__/editor/handlers/settings/reviewCommentAuthor.test.ts src/__tests__/webview/settings/settingsPageDefs.test.ts src/__tests__/config/settingsRegistry.test.ts` | passed |
| Existing graph/flow suite regression | `npm test -- src/__tests__/core/graph src/__tests__/features/flow/database.test.ts src/__tests__/features/flow/graphJsonCodec.test.ts src/__tests__/features/flow/indexer.comprehensive.test.ts src/__tests__/features/flow/indexerTags.test.ts src/__tests__/features/flow/indexer.pipeline.test.ts` | 418 passed |
| Real `@ironcalc/workbook` panel: typed cells, columns, freeze, widths, formula CF, non-colour cues, presets, identity unresolved default, sort regeneration, Title open-note, read-only derived/no row delete, overlay apply/invalid revert, conflict reload, undo/export messages, light/dark, accessibility/narrow, 10k | `npx playwright test src/__tests__/playwright/sheet-panel.spec.ts` | 12 passed |
| Acceptance evidence refreshed for shared settings surfaces touched by spec 231 | `npm run acceptance:verify -- specs/208-evening-mode/acceptance/evening-mode.md`; `npm run acceptance:verify -- specs/215-usability-fixes/acceptance/usability-fixes.md` | 2 + 4 rows verified |

## 10,000-note performance (Chromium harness, real IronCalc 0.9.1 wasm)

Measured with the production `sheet-panel` bundle on 10,000 generated notes (12 columns):

| Measurement | Result | Budget used |
| --- | ---: | --- |
| Page load to model ready (wall) | ~766 ms | < 15 s test guard |
| Model generation (`buildMs`) | ~495 ms | < 5 s test guard (probe baseline ~509 ms) |

The Playwright AC-006 test asserts row count 10,000, header/columns, typed cells and no `sheetApply` write messages.

## Visual QA

- Light theme: [evidence/sheet-light.png](evidence/sheet-light.png)
- Dark theme: [evidence/sheet-dark.png](evidence/sheet-dark.png)
- Checked: shared Flow header, Ephemeral view tag, preset bar active state, sort selector, Reload/Undo/Export snapshot, frozen header and Title column, formatted `yyyy-mm-dd` dates, `P1` priority cue, Blocked/Done styling with text, Owner `Unassigned` text/fill cue, read-only Links styling readable in both themes, IronCalc tabs hidden, shared Flow status bar with theme/mode controls. Dark mode fills/fonts follow Flow tokens; read-only columns set explicit foreground contrast.

## Accessibility checklist (FR-017 / AC-017)

- [x] Reachable by keyboard: preset buttons, sort select, Reload/Undo/Export, overlay select/input and Apply are native controls in tab order; grid Enter/F2 focuses the overlay editor; Escape resets input; Title opens note with click or Enter.
- [x] Visible focus: shared Button focus ring asserted in the keyboard Playwright test; overlay group uses `:focus-within` focus ring.
- [x] Accessible names: overlay group `Edit <column> for <note>`, labelled input/select `<column> for <note>`, preset toolbar/group names, `Sort by` label, icon help button "About Flow Sheets".
- [x] Shared ARIA/dialog rules: overlay is a labelled group, summary/notice use status, issues use alert; help uses shared `Dialog` (Escape/Close; backdrop does not close).
- [x] Non-colour cues: status text Blocked/Done, Owner `Unassigned`, priority `P1` number format plus bold; independent of fill colour.
- [x] Light/dark themes and shared Flow chrome/status bar: asserted in Playwright; theme tokens drive IronCalc palette and CF fills.
- [x] Narrow split layout (420×800): presets/sort/actions remain visible/wrapped; overlay clamps inside the grid viewport; no horizontal page overflow; test asserts overlay bounds and dialog copy.
- [x] In-panel help explains ephemeral sheet, source-of-truth rule, read-only cells, title open, conflicts/invalid revert/undo, labelled snapshot export, identity and ownership rules.

## Independent review resolutions

`review.md` records the bounded fresh review of the first implementation commit. Resolved before gate:

- **High** — capitalized frontmatter keys (`Status:`, `Priority:`, `Owner:`) now edit the existing key line in place via case-insensitive key lookup instead of appending a duplicate lowercase key; regression test added.
- **High** — a missing/non-finite/zero `expectedMtime` is now rejected as a conflict stop instead of skipping the guard; controller payload validation and writer/restore both enforce it; tests added.
- **Medium** — grid Enter/F2 shortcut is scoped away from toolbar buttons/selects/inputs so Enter still activates focused controls; Playwright keyboard test covers it.
- **Low fixes** — read-only text cells starting `=` render as text (leading apostrophe); snapshot CSV neutralizes formula-leading cells; Title pointer-up ignores non-cell/scrollbar clicks; `cellsUpdated` counts changed writes only; Status remains the fixed-option string column even with mixed data; frontmatter key parsing handles quoted keys/colons and comment lines.
- **Deferred (low, rationale)** — host snapshot still uses synchronous `statSync` per note; the 10k cost was measured in the harness not on 10k on-disk files (acceptable for MVP; profile before async paging). Rejected derived/data read-only attempts are reported as invalid reverts in the summary (conservative; no bytes written). Multi-line raw YAML text is trimmed per line rather than byte-exact source (typed value remains exact).

## Notes / residual risk

- Sorting/filtering regenerates the IronCalc model (D2); at 10k this is sub-second in the harness but a full regeneration, not an in-place sort.
- Snapshot export uses the host save-dialog seam and a clearly labelled CSV first line/filename; tests assert the pure CSV and handler payload without touching notes.
- The Playwright suite loads the 10k snapshot from the deterministic harness generator, not a 10k on-disk graph; host snapshot building is covered by Jest with a temp GraphDatabase.
- `.flow/people.yaml`, saved workbooks, native IronCalc AutoFilter/data validation and formula editing stay out of scope per spec.
