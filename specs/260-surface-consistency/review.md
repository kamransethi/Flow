# Review — spec 260 surface-consistency

## Reviewed scope

- Base SHA: `9bc9b1d99346365c5a2270e4239e7eebe7b0129c`
- Reviewed branch commits: `5d607ed` and `6152461` (`origin/surface-consistency`)
- Reviewer: one fresh bounded read-only `general` subagent session `ses_d38d7104cffeA5kI90l1dnRPYL`; no edits, no child agents, no gate run.
- Files inspected: `src/webview/core/panelOverflow.ts`, `uiDomPanels.ts`, `components/PanelShell.tsx`, `webview/cli-diagram-panel/{index,mountDiagramFileViewer}.ts`, `webview/features/ofkFileEditor.ts`, `editor/{diagramCliFileEditor,ofkFileEditor,diagramFileDocumentSync}.ts`, `shared/ui/{button,menu,block-menu}.css`, `shared/tokens/components.css`, `components/{Button,Dialog,UnsavedBar}.tsx`, `core/{dialogForm,dialogFormControls,dialogSystem,agentReviewBar,externalChangeBar}.ts`, `extensions/{ofk.css,agentReview,blockSelection,customImage,MarkdownFileLinkNode,textDiagramCard}`, `features/{linkPopover,reviewTab}`, `utils/iconPicker.*`, `harness/checks/{lint-message-contracts.js,baselines/design-tokens-baseline.json}`, `scripts/lib/bundleBudgets.js`, tests and spec/acceptance artifacts.

## Findings — round 1

- **Medium** — `src/webview/features/linkPopover.ts:216` and `src/webview/features/linkPopover.ts:292`: the popover danger-action helper never passed `iconStart`, so its "Remove link" action shipped without the required red icon. **Resolved:** the helper now takes `icon` and defaults danger actions to the shared trash icon; Remove link passes `link-break`; `linkPopoverBehaviour.test.ts` asserts the red-icon element exists on the danger action.
- **Low** — `src/webview/shared/ui/button.css:147-155`: the later `.ui-button-danger:disabled` border rule overrode the solid-confirm disabled `border-color: transparent`. **Resolved:** an explicit `.ui-button-danger-solid:disabled` rule follows the soft-danger disabled rule and restores a transparent border.
- **Low** — `src/__tests__/playwright/cli-diagram-panel.spec.ts:226-291`: the narrow folded-only test only checked a non-empty menu and clicked "Edit source" conditionally, and only used the D2 fixture. **Resolved:** the D2 narrow test now requires the folded "Zoom in" item, clicks it and asserts the zoom readout changes; a second Mermaid narrow test requires the same folded menu reachability. The Edit source toggle also gained an explicit aria-label/title so its icon-only compacted state keeps an accessible name.

## Tests and residual risk

- Review-scope checks run after fixes: `linkPopoverBehaviour.test.ts` (14 passed), `npm run lint:css`, focused Playwright CLI/OFK/surface specs, package `npm run lint:all`, full Jest (with `GIT_CONFIG_NOSYSTEM=1` on SHITBOX for spec 244 realgit/CLI env), full Playwright, `test:visual`, acceptance re-verification, E2E `.ofk` and feature-tour viewer test; the gate run on the final fresh-origin tree is recorded in the handoff.
- Residual: only win32 visual/acceptance baselines were refreshed on SHITBOX; the darwin visual gallery/agent-review/settings baselines may need refreshing on the MacBook when next run. No other blocking findings.
