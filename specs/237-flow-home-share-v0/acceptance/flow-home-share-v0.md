# Frame acceptance — flow-home-share-v0

Spec: specs/237-flow-home-share-v0/spec.md
Mockup: (manual)
Manifest: specs/237-flow-home-share-v0/acceptance/flow-home-share-v0.frames.json
Created: 2026-12-29

| Frame / menu            | Owning production surface                                                                                             | Concrete change                                                                                        | Test / check                                                      | Fresh screenshot                                                                         | Status   |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------- |
| status-up-to-date-light | `src/webview/home-panel/FlowHomeApp.tsx` `src/webview/home-panel/home-panel.css`                                      | Status strip under the Flow header, top of the one column, "Up to date"                                | `npx playwright test src/__tests__/playwright/home-panel.spec.ts` | `specs/237-flow-home-share-v0/acceptance/flow-home-share-v0/status-up-to-date-light.png` | complete |
| status-up-to-date-dark  | `src/webview/home-panel/FlowHomeApp.tsx` `src/webview/home-panel/home-panel.css`                                      | Status strip "Up to date" in dark theme                                                                | `npx playwright test src/__tests__/playwright/home-panel.spec.ts` | `specs/237-flow-home-share-v0/acceptance/flow-home-share-v0/status-up-to-date-dark.png`  | complete |
| status-changes-light    | `src/webview/home-panel/FlowHomeApp.tsx` `src/webview/home-panel/home-panel.css`                                      | Status strip "3 changes not shared" in light theme                                                     | `npx playwright test src/__tests__/playwright/home-panel.spec.ts` | `specs/237-flow-home-share-v0/acceptance/flow-home-share-v0/status-changes-light.png`    | complete |
| status-changes-dark     | `src/webview/home-panel/FlowHomeApp.tsx` `src/webview/home-panel/home-panel.css`                                      | Status strip "3 changes not shared" in dark theme                                                      | `npx playwright test src/__tests__/playwright/home-panel.spec.ts` | `specs/237-flow-home-share-v0/acceptance/flow-home-share-v0/status-changes-dark.png`     | complete |
| status-updates-light    | `src/webview/home-panel/FlowHomeApp.tsx` `src/webview/home-panel/home-panel.css`                                      | Status strip "2 team updates waiting" in light theme                                                   | `npx playwright test src/__tests__/playwright/home-panel.spec.ts` | `specs/237-flow-home-share-v0/acceptance/flow-home-share-v0/status-updates-light.png`    | complete |
| status-updates-dark     | `src/webview/home-panel/FlowHomeApp.tsx` `src/webview/home-panel/home-panel.css`                                      | Status strip "2 team updates waiting" in dark theme                                                    | `npx playwright test src/__tests__/playwright/home-panel.spec.ts` | `specs/237-flow-home-share-v0/acceptance/flow-home-share-v0/status-updates-dark.png`     | complete |
| status-both-light       | `src/webview/home-panel/FlowHomeApp.tsx` `src/webview/home-panel/home-panel.css`                                      | Status strip "3 to share + 2 updates waiting" in light theme                                           | `npx playwright test src/__tests__/playwright/home-panel.spec.ts` | `specs/237-flow-home-share-v0/acceptance/flow-home-share-v0/status-both-light.png`       | complete |
| status-both-dark        | `src/webview/home-panel/FlowHomeApp.tsx` `src/webview/home-panel/home-panel.css`                                      | Status strip "3 to share + 2 updates waiting" in dark theme                                            | `npx playwright test src/__tests__/playwright/home-panel.spec.ts` | `specs/237-flow-home-share-v0/acceptance/flow-home-share-v0/status-both-dark.png`        | complete |
| status-decision-light   | `src/webview/home-panel/FlowHomeApp.tsx` `src/webview/home-panel/home-panel.css`                                      | Status strip "Needs your decision" in light theme                                                      | `npx playwright test src/__tests__/playwright/home-panel.spec.ts` | `specs/237-flow-home-share-v0/acceptance/flow-home-share-v0/status-decision-light.png`   | complete |
| status-decision-dark    | `src/webview/home-panel/FlowHomeApp.tsx` `src/webview/home-panel/home-panel.css`                                      | Status strip "Needs your decision" in dark theme                                                       | `npx playwright test src/__tests__/playwright/home-panel.spec.ts` | `specs/237-flow-home-share-v0/acceptance/flow-home-share-v0/status-decision-dark.png`    | complete |
| share-card-light        | `src/webview/home-panel/LeftPanel.tsx` `src/webview/home-panel/ShareCard.tsx` `src/webview/home-panel/home-panel.css` | Share card atop the one column in light theme with file list, buttons, footer, closed Workspace health | `npx playwright test src/__tests__/playwright/home-panel.spec.ts` | `specs/237-flow-home-share-v0/acceptance/flow-home-share-v0/share-card-light.png`        | complete |
| share-card-dark         | `src/webview/home-panel/LeftPanel.tsx` `src/webview/home-panel/ShareCard.tsx` `src/webview/home-panel/home-panel.css` | Share card atop the one column in dark theme                                                           | `npx playwright test src/__tests__/playwright/home-panel.spec.ts` | `specs/237-flow-home-share-v0/acceptance/flow-home-share-v0/share-card-dark.png`         | complete |

## Required items

### status-up-to-date-light

- [x] Status strip under the Flow header, visible at the top of the one column, one line: "Up to date".
- [x] Status strip sits above the Share card.
- [x] One scrolling column with no tabs.

### status-up-to-date-dark

- [x] Status strip under the Flow header, visible at the top of the one column, one line: "Up to date".
- [x] Dark theme renders the strip with readable contrast.

### status-changes-light

- [x] Status strip one line: "3 changes not shared".
- [x] Light theme renders the strip with readable contrast.

### status-changes-dark

- [x] Status strip one line: "3 changes not shared" in dark theme.

### status-updates-light

- [x] Status strip one line: "2 team updates waiting".

### status-updates-dark

- [x] Status strip one line: "2 team updates waiting" in dark theme.

### status-both-light

- [x] Status strip one line: "3 to share + 2 updates waiting".

### status-both-dark

- [x] Status strip one line: "3 to share + 2 updates waiting" in dark theme.

### status-decision-light

- [x] Status strip one line: "Needs your decision".

### status-decision-dark

- [x] Status strip one line: "Needs your decision" in dark theme.

### share-card-light

- [x] Share card at the top of the one column.
- [x] Workspace name "Main workspace" in plain English.
- [x] Changed files list with New, Edited, Deleted markers.
- [x] Buttons "Get latest" and "Save & share 3" with per-state disabled states.
- [x] Footer "Last shared by Alex · 2h ago · History".
- [x] Inbox, Pipeline, Docs, Continue and This note follow below in one column.
- [x] Light theme.

### share-card-dark

- [x] Share card, file markers, buttons and footer remain readable in dark theme.
