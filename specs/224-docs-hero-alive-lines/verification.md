# Verification — docs-hero-alive-lines

Date: 2026-12-26
Branch/worktree: `docs-hero-alive-lines` (`.opencode/worktrees/docs-hero-alive-lines`, base `develop` `2998369`)
Production file: `docs/site/.vitepress/theme/FlowHome.vue`

## Supplied prototype fact-check

The supplied folder `Desktop\flow-docs-lines-prototype` contained `prompt.md`, `README.md`, `flowhome-hero-stripes.css`, `desktop-1440-lines.png` and `mobile-390-lines.png`. The README-mentioned `index.html`, `tablet-768-lines.png`, comparison images and videos were not present. The CSS snippet and both supplied renders are tracked under `prototype/`; tablet and reduced-motion acceptance were captured from the real docs build/preview, and `Mockup` metadata is `(manual)`.

## Implementation notes

- Added the approved SVG markup inside `.fx-hero` before `.fx-hero-in` and the wash/lines/mobile/reduced-motion CSS in the scoped style after `.fx-hero::before`.
- Adapted mobile rules into the existing `@media (max-width: 680px)` block (snippet used 640px) so the page keeps one mobile breakpoint; mobile values are unchanged (opacity 0.62, 1px stroke, `.line-extra` display none, wash 0.04).
- Verification caught that the snippet's reduced-motion selectors `.fx-lines` and `.fx-lines path` lost specificity to `.fx svg.fx-lines` and `.fx-lines path.pulse` in scoped CSS. The merged block uses `.fx svg.fx-lines` and `.fx-lines path.pulse`; computed animation names are `none` for wash, layer, base paths and pulse paths under reduced motion.
- No JavaScript, package or dependency change. Hero only; bottom CTA untouched.
- Animation properties: `fx-stripes-drift` and `fx-lines-drift` animate `transform` only; `fx-line-travel` animates `stroke-dashoffset` only on the 4 pulse paths (paint-only, required by the approved travelling-dash design). No layout properties.

## Commands and results (before gate)

| Command | Result |
| --- | --- |
| `npm run mockup:new -- docs-hero-alive-lines --frames "Desktop hero 1440, Tablet hero 768, Mobile hero 390, Reduced-motion static hero"` | Created spec `specs/224-docs-hero-alive-lines`, checklist and 4-frame manifest |
| `npm run docs:build` | Pass, Vitepress build complete in 3.11s (also run inside acceptance verify) |
| `npm run acceptance:verify -- specs/224-docs-hero-alive-lines/acceptance/docs-hero-alive-lines.md` | Pass, 4 rows verified; evidence written to `acceptance/docs-hero-alive-lines.evidence.json` |
| Browser verification against `npm run docs:preview -- --port 4173 --strictPort` (system Chrome, scratch script not tracked) | See measurements below; zero console errors and failed requests |
| `npm run lint:docs` / `npm run lint:specs` / `npm run lint:acceptance` | Passed; run before final commit |

## Browser measurements (real built preview)

Viewports: desktop 1440x1000, tablet 768x1024, mobile 390x845, reduced motion desktop 1440x1000.

| Check | Desktop | Tablet | Mobile | Reduced motion |
| --- | --- | --- | --- | --- |
| SVG layer size | 1440 x 777px | 768 x 670px | 390 x 798px | 1440 x 777px |
| Layer opacity | 1 | 1 | 0.62 | 1 |
| Wash opacity | 0.06 | 0.06 | 0.04 | 0.06 |
| Base stroke width | 1.3px | 1.3px | 1px | 1.3px |
| Visible paths (of 12) | 12 | 12 | 8 (`.line-extra` hidden) | 12 |
| Pulse opacity / dash | 0.34 / 140 1600 | same | same | 0.34 static |
| `pointer-events` | none | none | none | none |
| `aria-hidden` / `focusable` | true / false | true / false | true / false | true / false |
| `preserveAspectRatio` | `xMaxYMin slice` | `xMaxYMin slice` | `xMaxYMin slice` | `xMaxYMin slice` |
| Horizontal overflow | 0px | 0px | 0px | 0px |
| h1 / lede / note colors | `rgb(245,245,247)` / `rgba(245,245,247,0.78)` / `rgba(245,245,247,0.56)` | same | same | same |
| CTA lines/wash echoes | 0 | 0 | 0 | 0 |
| Animation names | drift + pulse + rise | same | same | all `none`, 0 animations |
| Console errors / failed requests | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |

- `fx-stripes-drift` and `fx-lines-drift` keyframes contain only `transform`; `fx-line-travel` contains only `stroke-dashoffset`. Running desktop load had 8 animations (wash drift, lines drift, 4 pulse travel, 2 existing `fx-rise`).
- H1/lede mask keeps lines out of the text column; screenshots reviewed against `prototype/desktop-1440-lines.png` and `prototype/mobile-390-lines.png`: subtle glowing curved lines top/right, text contrast/readability unchanged, no overlap or clipping. Screenshot captures pause animations after the 0.8s H1 rise so the stage shows the settled hero.
- `scriptCount` stayed at the 3 existing VitePress script tags; `git diff` touches no JS or dependency files.

## Performance (synthetic local measurement, not field data)

Method: system Chrome 1440x1000 loading the local built preview over localhost; `PerformanceObserver` for `layout-shift` and `largest-contentful-paint` registered before navigation, sampled after 4.5s. Baseline run hides the hero lines/wash via injected style before load.

| Run | CLS | LCP | LCP element |
| --- | --- | --- | --- |
| With lines | 0 | 312ms | `img` (`hero.webp`) |
| Baseline without lines/wash | 0 | 320ms | `img` (`hero.webp`) |

Limits: synthetic localhost run on one machine/browser, cached local assets, no network throttling, no real-user field data; numbers show no obvious LCP/CLS regression from this change only.

## Screenshots reviewed

- `acceptance/docs-hero-alive-lines/desktop-1440.png`
- `acceptance/docs-hero-alive-lines/tablet-768.png`
- `acceptance/docs-hero-alive-lines/mobile-390.png`
- `acceptance/docs-hero-alive-lines/reduced-motion-1440.png`
