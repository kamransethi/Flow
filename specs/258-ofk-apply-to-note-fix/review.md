# Review — spec 258 ofk-apply-to-note-fix

## Reviewed scope

- Base SHA: `9bc9b1d`; reviewed implementation commit `e9a0e04`; one fresh read-only bounded `flow-review` subagent session `ses_d38e94238ffeLfGzUWOb94tfg6` (no edits, no child agents, ~25-call cap). Follow-up Low fixes after review are in the next commit.
- Files inspected: `src/editor/ofkFenceCanvas.ts`, `src/editor/handlers/openflowCanvasCreateHandler.ts`, `src/editor/openflowCanvasProvider.ts`, `src/editor/openflowCanvasBridge.ts`, `src/features/activation/editors.ts`, `src/editor/flowChromeColors.ts`, focused tests including `src/__tests__/e2e/openflow-canvas.spec.ts`, `CHANGELOG.md`, `docs/site/03.diagrams/01.diagrams.md`, `harness/state/escaped-defects.json`, `specs/258-ofk-apply-to-note-fix/*`. Bundle save hook in `dist/ofk-canvas/assets/V2EditorPage-*.js` was checked for the `pagehide` flush.

## Findings

- **Low** — `src/editor/flowChromeColors.ts`: two values diverged from the Flow theme tokens they claimed to mirror (`light.secondaryBorder` `#EBEBEA` vs `--color-border` `#E9E9E7`; `dark.secondaryHover` `#34322D` vs `--color-hover` `#2D2B27`). **Resolved:** aligned both values with `flow-light.css` / `flow-dark.css`.
- **Low** — `src/editor/openflowCanvasProvider.ts:142-148`: an inactive live panel saved the document directly without clearing VS Code's workbench dirty indicator while returning true. **Resolved by scope note:** Apply to note is only reachable from the active canvas webview, and the active path runs `workbench.action.files.save` (covered by E2E and a new unit test); the direct `document.save()` fallback remains for non-active/unit paths. Residual documented in `plan.md`.
- **Low (test gap)** — `src/editor/ofkFenceCanvas.ts:155-160` and `src/editor/openflowCanvasProvider.ts`: no unit test covered `saveCanvas` returning false falling back to `workspace.fs.writeFile`, or the active workbench-save path. **Resolved:** added both unit tests in `ofkFenceCanvas.test.ts` and `openflowCanvasProvider.test.ts`.
- **Low (edge/residual)** — `src/editor/ofkFenceCanvas.ts:43-57`: linked sessions are in-memory, keyed by exact URI, and not restored after extension reload/open of the diagram later; `noteUri` is stored for origin context. **Accepted residual:** documented in `plan.md`; FR-002 allows the original no-session warning for canvases without a known note origin.

## Verdict

No blocking findings. CSP/nonce/escaping preserved; the fence-origin apply path is unchanged; the `pagehide` flush depends on the pinned OpenFlowKit bundle's save hook (covered by the immediate-Apply E2E, re-check on bundle bumps).

## Tests and residual risk

- Focused evidence at review time: Jest 4 suites / 39 passed; real VS Code E2E `openflow-canvas.spec.ts` 3 passed; `eslint`, `typecheck`, design-token audit and `lint:all` passed; six evidence screenshots viewed.
- Post-review focused evidence: Jest 4 suites / 41 passed after the added Low tests; `npm run gate` result recorded in the handoff. Residual risk: linked-origin sessions are in-memory for the session that created the canvas; a direct-open canvas with no origin keeps the original warning.
