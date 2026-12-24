# Frame acceptance — themes

Spec: specs/001-themes/spec.md
Mockup: specs/001-themes/flow-themes-placemat.html
Manifest: specs/001-themes/acceptance/themes.frames.json
Created: 2026-12-19

| Frame / menu | Owning production surface | Concrete change | Test / check | Fresh screenshot | Status |
| --- | --- | --- | --- | --- | --- |
| cupertino-crisp — Cupertino Crisp | `src/webview/shared/themes/theme-cupertino-crisp.css`, `src/shared/flowThemePresets.ts`, `src/webview/shared/themes/flow-light.css`, `src/webview/shared/themes/flow-dark.css`, `src/webview/shared/themes/code.css`, `src/webview/editor.prose.css` | Add Cupertino Crisp Light/Dark tokens, accessible accent ink and cool syntax palette to the production editor | `npx playwright test src/__tests__/playwright/themes.spec.ts` | `specs/001-themes/acceptance/themes/cupertino-crisp.png` | complete |
| executive-navy — Executive Navy | `src/webview/shared/themes/theme-executive-navy.css`, `src/shared/flowThemePresets.ts`, `src/webview/shared/themes/flow-light.css`, `src/webview/shared/themes/flow-dark.css`, `src/webview/shared/themes/code.css`, `src/webview/editor.prose.css` | Add Executive Navy Light/Dark tokens, accessible accent ink and cool syntax palette to the production editor | `npx playwright test src/__tests__/playwright/themes.spec.ts` | `specs/001-themes/acceptance/themes/executive-navy.png` | complete |
| warm-editorial — Warm Editorial | `src/webview/shared/themes/theme-warm-editorial.css`, `src/shared/flowThemePresets.ts`, `src/webview/shared/themes/flow-light.css`, `src/webview/shared/themes/flow-dark.css`, `src/webview/shared/themes/code.css`, `src/webview/editor.prose.css` | Add Warm Editorial Light/Dark tokens, accessible #965743 accent ink, white on-accent ink and warm syntax palette to the production editor | `npx playwright test src/__tests__/playwright/themes.spec.ts` | `specs/001-themes/acceptance/themes/warm-editorial.png` | complete |
| obsidian-craft — Obsidian Craft | `src/webview/shared/themes/theme-obsidian-craft.css`, `src/shared/flowThemePresets.ts`, `src/webview/shared/themes/flow-light.css`, `src/webview/shared/themes/flow-dark.css`, `src/webview/shared/themes/code.css`, `src/webview/editor.prose.css` | Add Obsidian Craft Light/Dark tokens, accessible indigo accent ink and precision-cool syntax palette to the production editor | `npx playwright test src/__tests__/playwright/themes.spec.ts` | `specs/001-themes/acceptance/themes/obsidian-craft.png` | complete |
| nordic-paper — Nordic Paper | `src/webview/shared/themes/theme-nordic-paper.css`, `src/shared/flowThemePresets.ts`, `src/webview/shared/themes/flow-light.css`, `src/webview/shared/themes/flow-dark.css`, `src/webview/shared/themes/code.css`, `src/webview/editor.prose.css` | Add Nordic Paper Light/Dark tokens, accessible #316F85 accent ink, white on-accent ink and paper syntax palette to the production editor | `npx playwright test src/__tests__/playwright/themes.spec.ts` | `specs/001-themes/acceptance/themes/nordic-paper.png` | complete |
| fintech-slate — Fintech Slate | `src/webview/shared/themes/theme-fintech-slate.css`, `src/shared/flowThemePresets.ts`, `src/webview/shared/themes/flow-light.css`, `src/webview/shared/themes/flow-dark.css`, `src/webview/shared/themes/code.css`, `src/webview/editor.prose.css` | Add Fintech Slate Light/Dark tokens, accessible blurple accent ink and technical syntax palette to the production editor | `npx playwright test src/__tests__/playwright/themes.spec.ts` | `specs/001-themes/acceptance/themes/fintech-slate.png` | complete |
| monochrome-void — Monochrome Void | `src/webview/shared/themes/theme-monochrome-void.css`, `src/shared/flowThemePresets.ts`, `src/webview/shared/themes/flow-light.css`, `src/webview/shared/themes/flow-dark.css`, `src/webview/shared/themes/code.css`, `src/webview/editor.prose.css` | Add Monochrome Void Light/Dark tokens, accessible accent ink and stark syntax palette to the production editor | `npx playwright test src/__tests__/playwright/themes.spec.ts` | `specs/001-themes/acceptance/themes/monochrome-void.png` | complete |
| emerald-strategy — Emerald Strategy | `src/webview/shared/themes/theme-emerald-strategy.css`, `src/shared/flowThemePresets.ts`, `src/webview/shared/themes/flow-light.css`, `src/webview/shared/themes/flow-dark.css`, `src/webview/shared/themes/code.css`, `src/webview/editor.prose.css` | Add Emerald Strategy Light/Dark tokens, accessible emerald accent ink and analytical syntax palette to the production editor | `npx playwright test src/__tests__/playwright/themes.spec.ts` | `specs/001-themes/acceptance/themes/emerald-strategy.png` | complete |
| rose-lumiere — Rosé Lumière | `src/webview/shared/themes/theme-rose-lumiere.css`, `src/shared/flowThemePresets.ts`, `src/webview/shared/themes/flow-light.css`, `src/webview/shared/themes/flow-dark.css`, `src/webview/shared/themes/code.css`, `src/webview/editor.prose.css` | Add Rosé Lumière Light/Dark tokens, accessible #9C4A61/#E87A93 accent inks, white on-accent ink and warm editorial syntax palette to the production editor | `npx playwright test src/__tests__/playwright/themes.spec.ts` | `specs/001-themes/acceptance/themes/rose-lumiere.png` | complete |
| lavender-atelier — Lavender Atelier | `src/webview/shared/themes/theme-lavender-atelier.css`, `src/shared/flowThemePresets.ts`, `src/webview/shared/themes/flow-light.css`, `src/webview/shared/themes/flow-dark.css`, `src/webview/shared/themes/code.css`, `src/webview/editor.prose.css` | Add Lavender Atelier Light/Dark tokens, accessible #6E46D4/#A78BFA accent inks, white on-accent ink and cool botanical syntax palette to the production editor | `npx playwright test src/__tests__/playwright/themes.spec.ts` | `specs/001-themes/acceptance/themes/lavender-atelier.png` | complete |
| theme-switcher — Status-bar theme switcher | `src/webview/shared/flowStatusbar.ts`, `src/webview/shared/ui/flow-statusbar.css`, `src/webview/components/FlowStatusbar.tsx`, `src/webview/chrome/editorStatusbar.ts`, `src/webview/chrome/editorShell.css`, `src/editor/flowChromeBridge.ts`, `src/editor/handlers/flowChromeHandler.ts`, `src/webview/core/uiDomPanels.ts`, `src/webview/components/PanelShell.tsx`, `src/webview/office-panel/officeChrome.ts`, `src/webview/features/ofkFileEditor.ts`, `src/shared/flowStatusbar.ts`, `src/shared/flowThemePresets.ts`, `src/webview/icons/phosphorIcons.ts` | Share one Flow status bar across the Markdown editor, Office, PDF, spreadsheet, diagram viewer, BPMN, drawing, HTML outline, Graph and `.ofk` file editor with a Theme swatch-card picker, one sun/moon Light/Dark toggle and the host status items moved out of the native VS Code status bar | `npx playwright test src/__tests__/playwright/themes.spec.ts` | `specs/001-themes/acceptance/themes/theme-switcher.png` | complete |

## Required items

### cupertino-crisp — Cupertino Crisp

- [x] Light core palette matches spec: Canvas #FFFFFF, Surface #F5F5F7, Border #E5E5EA, Text #1D1D1F, Muted #86868B, Accent #0071E3.
- [x] Dark core palette matches spec: Canvas #1C1C1E, Surface #2C2C2E, Border #38383A, Text #F5F5F7, Muted #98989D, Accent #0A84FF.
- [x] Light and Dark on-accent and text accent pairs pass 4.5:1; production captions use an accessible muted ink derived from #86868B / #98989D.
- [x] Production editor screenshot shows the Light and Dark palettes on headings, body, link, quote, inline code, code syntax, task check and table with `data-theme-preset="cupertino-crisp"`.

### executive-navy — Executive Navy

- [x] Light core palette matches spec: Canvas #F8F9FA, Surface #EDF1F5, Border #D8E0E8, Text #051C2C, Muted #52606D, Accent #2251FF.
- [x] Dark core palette matches spec: Canvas #051C2C, Surface #0A2A40, Border #163E59, Text #F0F4F8, Muted #829AB1, Accent #4D7CFF.
- [x] Light and Dark on-accent and text accent pairs pass 4.5:1; production captions use an accessible muted ink derived from #52606D / #829AB1.
- [x] Production editor screenshot shows the Light and Dark palettes on headings, body, link, quote, inline code, code syntax, task check and table with `data-theme-preset="executive-navy"`.

### warm-editorial — Warm Editorial

- [x] Light core palette matches spec: Canvas #FAF7F5, Surface #F2ECE7, Border #E4DBD3, Text #2C2A29, Muted #7A726D, Accent #C86D51.
- [x] Dark core palette matches spec: Canvas #1E1B1A, Surface #292524, Border #3A3432, Text #EAE3DD, Muted #9E938C, Accent #E0896E.
- [x] Warm Editorial Light uses #965743 for accent text (#C86D51 stays on fills and rules); both modes use #FFFFFF on-accent ink on the solid action fill, all >= 4.5:1.
- [x] Production editor screenshot shows the Light and Dark palettes on headings, body, link, quote, inline code, code syntax, task check and table with `data-theme-preset="warm-editorial"`.

### obsidian-craft — Obsidian Craft

- [x] Light core palette matches spec: Canvas #FAFAFA, Surface #F0F1F4, Border #E2E4E9, Text #18191D, Muted #6C707E, Accent #5E6AD2.
- [x] Dark core palette matches spec: Canvas #0F1012, Surface #18191D, Border #272930, Text #E2E4E9, Muted #8A8F9E, Accent #737FE6.
- [x] Light and Dark on-accent and text accent pairs pass 4.5:1; production captions use an accessible muted ink derived from #6C707E / #8A8F9E.
- [x] Production editor screenshot shows the Light and Dark palettes on headings, body, link, quote, inline code, code syntax, task check and table with `data-theme-preset="obsidian-craft"`.

### nordic-paper — Nordic Paper

- [x] Light core palette matches spec: Canvas #F7F6F3, Surface #EFECE6, Border #E3DFD7, Text #37352F, Muted #787774, Accent #2EAADC.
- [x] Dark core palette matches spec: Canvas #191919, Surface #222222, Border #303030, Text #D4D4D4, Muted #8A8A8A, Accent #45B8E8.
- [x] Nordic Paper Light uses #316F85 accent text (#2EAADC stays on fills/rules); the solid action fill uses #FFFFFF on-accent ink, all >= 4.5:1 for text.
- [x] Production editor screenshot shows the Light and Dark palettes on headings, body, link, quote, inline code, code syntax, task check and table with `data-theme-preset="nordic-paper"`.

### fintech-slate — Fintech Slate

- [x] Light core palette matches spec: Canvas #F6F9FC, Surface #EBF1F6, Border #D8E2EC, Text #0A2540, Muted #425466, Accent #635BFF.
- [x] Dark core palette matches spec: Canvas #0A2540, Surface #113254, Border #1E466E, Text #F6F9FC, Muted #8FA6BC, Accent #7A73FF.
- [x] Accent text is #534EEF in Light and #948FFE in Dark with #FFFFFF on-accent ink; all text and syntax pairs pass 4.5:1.
- [x] Production editor screenshot shows the Light and Dark palettes on headings, body, link, quote, inline code, code syntax, task check and table with `data-theme-preset="fintech-slate"`.

### monochrome-void — Monochrome Void

- [x] Light core palette matches spec: Canvas #FFFFFF, Surface #F4F4F5, Border #E4E4E7, Text #09090B, Muted #71717A, Accent #0070F3.
- [x] Dark core palette matches spec: Canvas #000000, Surface #111111, Border #262626, Text #EDEDED, Muted #888888, Accent #3291FF.
- [x] Light and Dark on-accent and text accent pairs pass 4.5:1; production captions use an accessible muted ink derived from #71717A / #888888.
- [x] Production editor screenshot shows the Light and Dark palettes on headings, body, link, quote, inline code, code syntax, task check and table with `data-theme-preset="monochrome-void"`.

### emerald-strategy — Emerald Strategy

- [x] Light core palette matches spec: Canvas #FFFFFF, Surface #F2F6F4, Border #DCE6E1, Text #1F2937, Muted #5C6B64, Accent #005B41.
- [x] Dark core palette matches spec: Canvas #0D1B17, Surface #142923, Border #224037, Text #ECF3F0, Muted #88A096, Accent #10B981.
- [x] The solid action fill uses #FFFFFF on-accent ink; all text, accent and syntax pairs pass 4.5:1 in both modes.
- [x] Production editor screenshot shows the Light and Dark palettes on headings, body, link, quote, inline code, code syntax, task check and table with `data-theme-preset="emerald-strategy"`.

### rose-lumiere — Rosé Lumière

- [x] Light core palette matches spec: Canvas #FCF8F8, Surface #F5ECEE, Border #E8D8DC, Text #2E1F24, Muted #7E686F, Accent #C95D76.
- [x] Dark core palette matches spec: Canvas #1B1416, Surface #261C1F, Border #3B2B30, Text #F4EBEF, Muted #A38B93, Accent #E87A93.
- [x] Rosé Lumière Light uses #9C4A61 for accent text (#C95D76 stays on fills and rules); both modes use #FFFFFF on-accent ink on the solid action fill, all >= 4.5:1.
- [x] Production editor screenshot shows the Light and Dark palettes on headings, body, link, quote, inline code, code syntax, task check and table with `data-theme-preset="rose-lumiere"`.

### lavender-atelier — Lavender Atelier

- [x] Light core palette matches spec: Canvas #FAF8FC, Surface #F1ECF7, Border #E1D8EB, Text #241E30, Muted #6E6580, Accent #8A5CF5.
- [x] Dark core palette matches spec: Canvas #16141C, Surface #201D29, Border #322D40, Text #ECE8F4, Muted #968CA8, Accent #A78BFA.
- [x] Lavender Atelier Light uses #6E46D4 for accent text (#8A5CF5 stays on fills and rules); both modes use #FFFFFF on-accent ink on the solid action fill, all >= 4.5:1.
- [x] Production editor screenshot shows the Light and Dark palettes on headings, body, link, quote, inline code, code syntax, task check and table with `data-theme-preset="lavender-atelier"`.

### theme-switcher — Status-bar theme switcher

- [x] One shared Flow status bar renders on every document/panel webview (Markdown editor, Office, PDF, spreadsheet, diagram viewer, BPMN, drawing, HTML outline, Graph and `.ofk` file editor) with a Theme button showing the current theme name and palette icon and one single sun/moon toggle button for Light/Dark.
- [x] Clicking Theme opens a two-column popover above the status bar with all 11 cards (Flow plus the 10 curated themes), each showing the theme name and four live swatches for Canvas, Surface, Accent and Text in the active mode; the active card is marked with a check and accent border.
- [x] Choosing a card applies `flow.themePreset` and closes the popover; clicking the single mode toggle applies `flow.theme` and swaps its sun/moon icon and accessible label; both persist through the existing `updateSetting` path and every surface follows host theme broadcasts.
- [x] The shared bar renders the moved host Graph, Writing, Updates and Done flash items once (no native VS Code status bar items), runs allow-listed host commands on click and is classified for every webview build entry by `src/__tests__/architecture/webviewSurfaceChrome.test.ts`.
- [x] The popover supports arrow keys, Home/End, Escape and outside-click dismissal with focus returning to the Theme button. The production screenshot `specs/001-themes/acceptance/themes/theme-switcher.png` shows the open grid in Light with Rosé Lumière active and the shared status bar items, and the Playwright check verifies the Dark swatches and single mode toggle.
