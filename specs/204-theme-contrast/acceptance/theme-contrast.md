# Frame acceptance — theme-contrast

Spec: specs/204-theme-contrast/spec.md
Mockup: specs/204-theme-contrast/theme-contrast-mockup.html
Manifest: specs/204-theme-contrast/acceptance/theme-contrast.frames.json
Created: 2026-12-22

| Frame / menu | Owning production surface | Concrete change | Test / check | Fresh screenshot | Status |
| --- | --- | --- | --- | --- | --- |
| theme-controls — Theme control contrast | `src/webview/shared/themes/theme-warm-editorial.css`, `src/webview/shared/themes/theme-rose-lumiere.css`, `src/webview/shared/themes/theme-lavender-atelier.css`, `src/webview/shared/themes/theme-nordic-paper.css`, `src/webview/shared/themes/flow-light.css`, `src/webview/shared/themes/flow-dark.css`, `src/webview/shared/tokens/components.css`, `src/webview/shared/ui/button.css`, `src/webview/shared/ui/control.css`, `src/webview/shared/ui/status.css`, `src/webview/editor.prose.css` | Solve Light themes with white ink on darkened solid accent/danger fills; raise muted/subtle/placeholder and info-chip contrast; give switch tracks and focus rings 3:1 contrast | `npx playwright test src/__tests__/playwright/themes.spec.ts` | `specs/204-theme-contrast/acceptance/theme-contrast/theme-controls.png` | complete |
| theme-controls-dark — Dark theme control contrast | `src/webview/shared/themes/theme-warm-editorial.css`, `src/webview/shared/themes/theme-rose-lumiere.css`, `src/webview/shared/themes/theme-lavender-atelier.css`, `src/webview/shared/themes/theme-nordic-paper.css`, `src/webview/shared/themes/flow-light.css`, `src/webview/shared/themes/flow-dark.css`, `src/webview/shared/tokens/components.css`, `src/webview/shared/ui/button.css`, `src/webview/shared/ui/control.css`, `src/webview/shared/ui/status.css`, `src/webview/editor.prose.css` | Use the darkened solid accent fill with white on-accent ink in Dark themes instead of dark ink on light fills; keep bright accent text for links and status inks; fix switch off-track and danger solid ink | `npx playwright test src/__tests__/playwright/themes.spec.ts` | `specs/204-theme-contrast/acceptance/theme-contrast/theme-controls-dark.png` | complete |

## Required items

### theme-controls — Theme control contrast

- [x] Primary action renders white text on Warm Editorial Light solid accent `#B05438` with >=4.5:1 contrast (hover `#A04F36` too).
- [x] Secondary renders themed controls surface with primary text >=4.5:1.
- [x] Delete permanently renders white on the solid danger fill `#B91C1C` >=4.5:1.
- [x] Note title label and Untitled note placeholder render >=4.5:1 on the input surface.
- [x] Enabled switch (checked) and Off switch track/thumb clear 3:1; off track uses `#808080`.
- [x] Info, warning and selected chips render their tone text >=4.5:1 on tinted backgrounds.

### theme-controls-dark — Dark theme control contrast

- [x] Primary action renders white text on Warm Editorial Dark solid accent `#BC4B28` with >=4.5:1 rest and hover contrast.
- [x] Secondary renders dark themed controls surface with light primary text >=4.5:1.
- [x] Delete permanently renders white on dark solid danger `#D32F2F` >=4.5:1.
- [x] Note title label and Untitled note placeholder render light ink >=4.5:1 on the dark input surface.
- [x] Enabled switch (checked) and Off switch track/thumb clear 3:1 on dark surfaces.
- [x] Info, warning and selected chips render >=4.5:1 on dark tinted backgrounds.
