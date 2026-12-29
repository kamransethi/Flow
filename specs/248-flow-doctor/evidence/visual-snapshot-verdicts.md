# Visual snapshot verdicts — spec 248 finish (option A)

Context: `flow-doctor` was integrated with `origin/develop` `2802931` (left panel 246, toolbar overflow 249, graph 221). The merged-tree `test:visual` gate failed 3 Windows snapshots, and the exact same 3 failed on the clean `develop` main checkout at `2802931` (no doctor code). Doctor changes no CSS, components or settings UI. Option A approved refreshing only these 3 Windows snapshots in-lane after visual inspection.

Method: compared expected (committed snapshot) vs actual (merged-tree render) and the Playwright diff image, cropped changed regions with `System.Drawing`, inspected the crops, and regenerated only the affected tests with
`npx playwright test src/__tests__/playwright/component-gallery.visual.spec.ts --grep "gallery-(light|dark)" --update-snapshots`
and
`npx playwright test src/__tests__/playwright/visual.spec.ts --grep "settings chrome renders with compiled CSS" --update-snapshots`.

| Snapshot | Changed region / pixels | What changed in the image | Why it matches landed UI | Verdict |
| --- | --- | --- | --- | --- |
| `src/__tests__/playwright/component-gallery.visual.spec.ts-snapshots/gallery-light-chromium-win32.png` | Rows 3980-4007, cols 240-452; 4,543 diff pixels of 1050x12855 | In the `PANELSHELL` example header, the `Find` search input is now a compact right-aligned field beside the zoom/fit/Export controls instead of stretching across the gap after `Spreadsheet budget-2026.xlsx`. No other section changes. | Spec 249 (`872b78b` / `63c8b51`) refactored `PanelShell` to the shared measured-overflow layout with compact header inputs. All controls remain present, aligned, unclipped and non-overlapping; only the input width changed. | Accept; no doctor regression |
| `src/__tests__/playwright/component-gallery.visual.spec.ts-snapshots/gallery-dark-chromium-win32.png` | Same region; 4,547 diff pixels of 1050x12855 | Identical `PanelShell` `Find` compact-input change in dark theme. | Same as light; theme colors and layout remain intact. | Accept; no doctor regression |
| `src/__tests__/playwright/visual.spec.ts-snapshots/settings-panel-chromium-win32.png` | Rows 329-719 across 225-1266; 61,070 diff pixels of 1280x720 | Settings → Editor → Appearance now shows a new `Flow Home panel theme` row directly after `Mode`: label, description "Flow Home sidebar: follow VS Code or use the Flow theme.", and select set to `VS Code (default)`. Rows below shift down by one row; all existing rows and the sidebar remain intact with no overlap/clipping beyond the original viewport scroll. | Spec 246 (`b20ee2b`) dropped the `flow.home.enabled` gate and removed `conditionalOn` from the `homePanelTheme` editor-page setting, so the already-defined row is now always visible in Settings. | Accept; no doctor regression |

Regeneration touched exactly these three tracked PNGs (no blanket snapshot update). The merged-tree full gate was rerun after committing them.
