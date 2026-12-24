# Flow review — 204-theme-contrast

## Scope and pinned diff

- Base: `d398eba` (merge-base with `develop`)
- Reviewed commit: `5a87a54` (`fix(themes): enforce accessible contrast across theme controls`)
- Follow-up review fixes: working commit after `5a87a54` (listed below)
- Reviewer: fresh bounded subagent `ses_d61d41cf1ffeycUyIZmVzTJsWA`
- Files reviewed: full `git diff d398eba..5a87a54`, focused on `src/shared/flowThemePresets.ts`, `scripts/generate-theme-presets.js`, `src/webview/shared/tokens/**`, `src/webview/shared/themes/**`, component CSS call sites, form/DMN mapping CSS, `flowThemePresets.test.ts`, `themes.spec.ts`, `specs/204-theme-contrast/**`, and historical `specs/001-themes/**` claims.

## Findings and resolutions

- **medium** `src/webview/dmn-panel/dmn-dark.css:30` and `src/webview/dmn-panel/dmn-dark.css:62` — `--bio-canvas-accent` and `.djs-outline` still used raw `--color-accent`, which can fall below 3:1 on light canvases (Nordic Paper Light ≈2.5:1). **Fixed:** both now use `--color-accent-solid`.
- **low** `src/webview/extensions/images.css:105-107` — hovered image resize handle used raw `--color-accent-hover`. **Fixed:** uses `--color-accent-solid-hover`.
- **low** `src/webview/shared/themes/flow-light.css:34-35` — duplicated `--color-fg-on-danger` declaration. **Fixed:** removed duplicate; also declared `--color-switch-track-off` explicitly in Flow Dark.
- **low** `specs/001-themes/flow-themes-placemat.html` — historical mockup still records the pre-203 dark `onAccent` inks while the catalog/spec 203 use white. **Disposition:** keep the tracked 2026-12-19 mockup as the historical design record; spec 203 and its new `theme-controls` frame supersede it for action-button contrast (updating the old mockup would also invalidate its historical manifest hash for no product gain).
- **Residual test gap (accepted):** browser acceptance captures Warm Editorial Light/Dark at rest; all ten presets × modes and hover/focus/status/switch/error pairs are covered by the Jest token matrix (`flowThemePresets.test.ts`), including placeholder-on-every-surface, focus on canvas/sidebar/raised/input/controls and switch track/thumb against canvas/sidebar/raised. The controls browser test still asserts real computed pairs on Warm Editorial at rest.

## Tests and checks

- `npm test -- --runInBand` — 808 suites passed, 8962 tests passed (full Jest).
- `npm test -- src/__tests__/shared/flowThemePresets.test.ts src/__tests__/webview/tokenLayers.test.ts --runInBand` — 61 passed after review fixes.
- `npm run lint:all` — green before review fixes; re-run after fixes.
- `npm run test:visual:update` — 44 passed; updated intentional Flow/theme chrome baselines.
- `npx playwright test src/__tests__/playwright/themes.spec.ts` — 13 passed.
- `npm run acceptance:verify` for `001-themes`, `204-theme-contrast`, `181-visual-uplift`, `201-dmn-form-panels` — green; re-verify affected specs after review fixes.
- `npm run gate` — final gate recorded in the finish step.

## Residual risk

- The shared token/component change affects every Flow-following webview; visual baselines and acceptance evidence are refreshed, and no blocking findings remain.
- `--syntax-comment` / `--syntax-blockquote` remain at their existing values (currently unused by source CSS); no user-visible regression.
