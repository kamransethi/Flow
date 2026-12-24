# Frame acceptance — evening-mode

Spec: specs/208-evening-mode/spec.md
Mockup: specs/208-evening-mode/mockup.html
Manifest: specs/208-evening-mode/acceptance/evening-mode.frames.json
Created: 2026-12-22

| Frame / menu | Owning production surface | Concrete change | Test / check | Fresh screenshot | Status |
| --- | --- | --- | --- | --- | --- |
| evening-controls — Three-mode status-bar control and Settings row | `src/webview/shared/flowStatusbar.ts` `src/webview/settings/pages/editorPage.ts` `src/config/settingsRegistry.ts` | Three-mode cycle button with per-mode icon and label, and the Settings Mode select | `npx playwright test src/__tests__/playwright/themes.spec.ts` | `specs/208-evening-mode/acceptance/evening-mode/evening-statusbar.png` | complete |
| evening-editor — Evening editor with light paper in dark chrome | `src/webview/shared/flowTheme.ts` `src/webview/utils/editorMeta.ts` `src/webview/core/uiDomOverlays.ts` | Evening light paper scope inside dark chrome and origin-scoped floating menus | `npx playwright test src/__tests__/playwright/themes.spec.ts` | `specs/208-evening-mode/acceptance/evening-mode/evening-flow.png` | complete |

## Required items

### evening-controls — Three-mode status-bar control and Settings row

- [x] Three-mode cycle and Settings mode row
- [x] Switch to Evening mode
- [x] Switch to Night mode
- [x] Mode

### evening-editor — Evening editor with light paper in dark chrome

- [x] Dark chrome around a light paper card
- [x] Theme: Flow
- [x] Payments onboarding
