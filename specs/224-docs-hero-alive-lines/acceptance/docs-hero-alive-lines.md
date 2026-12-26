# Frame acceptance — docs-hero-alive-lines

Spec: specs/224-docs-hero-alive-lines/spec.md
Mockup: (manual)
Manifest: specs/224-docs-hero-alive-lines/acceptance/docs-hero-alive-lines.frames.json
Created: 2026-12-26

| Frame / menu | Owning production surface | Concrete change | Test / check | Fresh screenshot | Status |
| --- | --- | --- | --- | --- | --- |
| Desktop hero 1440 | `docs/site/.vitepress/theme/FlowHome.vue` | Original subtle alive curved SVG lines top/right with glow, 4 travelling pulses, 38s drift, 0.06 wash and diagonal mask, hero-only | `npm run docs:build` | `specs/224-docs-hero-alive-lines/acceptance/docs-hero-alive-lines/desktop-1440.png` | complete |
| Tablet hero 768 | `docs/site/.vitepress/theme/FlowHome.vue` | Same subtle lines and wash at 768px with right-edge slice, unchanged text contrast and no overflow | `npm run docs:build` | `specs/224-docs-hero-alive-lines/acceptance/docs-hero-alive-lines/tablet-768.png` | complete |
| Mobile hero 390 | `docs/site/.vitepress/theme/FlowHome.vue` | Mobile layer opacity 0.62, 1px stroke, extra lines hidden, wash 0.04, right-edge slice and readable text | `npm run docs:build` | `specs/224-docs-hero-alive-lines/acceptance/docs-hero-alive-lines/mobile-390.png` | complete |
| Reduced-motion static hero | `docs/site/.vitepress/theme/FlowHome.vue` | All wash, layer and pulse animations off under prefers-reduced-motion; static lines remain visible | `npm run docs:build` | `specs/224-docs-hero-alive-lines/acceptance/docs-hero-alive-lines/reduced-motion-1440.png` | complete |

## Required items

### Desktop hero 1440

- [x] 8 curved SVG paths concentrated top/right, stroke 1.3px, opacity 0.18–0.30, gradient #64d2ff → #7cc7ff → #2997ff → #5e5ce6, glow drop-shadow(0 0 6px rgba(80,170,255,.30))
- [x] 4 travelling pulse segments dash 140/1600 opacity 0.34, 30–42s; whole-layer drift 38s alternate ±8px/±5px; wash opacity 0.06; diagonal mask away from headline/lede
- [x] `.fx svg.fx-lines` beats generic 18px `.fx svg` icon rule; full-bleed, pointer-events none, aria-hidden true, focusable false, no cursor interaction
- [x] Hero-only: no lines or wash echo in the bottom CTA
- [x] Headline, lede, badge, buttons and note keep unchanged contrast/readability with no overlap, clipping or horizontal overflow; fresh real docs build screenshot

### Tablet hero 768

- [x] Subtle lines layer and wash visible top/right at 768px with preserveAspectRatio xMaxYMin slice keeping lines on the right edge
- [x] Text contrast/readability unchanged; no overlap, clipping or horizontal overflow; fresh real docs build screenshot

### Mobile hero 390

- [x] Layer opacity 0.62, stroke 1px, `.line-extra` paths hidden (8 visible paths), wash opacity 0.04
- [x] preserveAspectRatio xMaxYMin slice keeps lines on the right edge; text readable, no overlap, clipping or horizontal overflow; fresh real docs build screenshot

### Reduced-motion static hero

- [x] prefers-reduced-motion: reduce sets animation-name none on wash, `.fx-lines` layer, base paths and pulse paths
- [x] Static glowing lines remain visible; no drift or pulse motion; fresh real docs build screenshot under reduced motion
