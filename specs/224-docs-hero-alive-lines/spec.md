# Feature Specification: docs-hero-alive-lines

**Mockup**: `(manual)`
**Spec**: `224-docs-hero-alive-lines`
**Created**: 2026-12-26
**Status**: Implemented (2026-12-26)
**Workflow**: mockup-frames

## Sections

- Problem
- Frame requirements
- Decisions
- Behaviour
- Design
- Out of scope
- Testing
- Files

## Problem

The Flow docs landing hero (`docs/site/.vitepress/theme/FlowHome.vue`) currently has a static blue/black gradient and dot grid only. Kamran approved the "subtle lines" prototype on 2026-12-26: "I like the subtle lines version. The other options are a bit too invisible. Do this update to the docs site." The update adds original, subtle, living curved lines to the hero only: professional and state of the art without distracting from the headline or lede, with no CTA echo.

Approved reference artifacts supplied in the prototype folder (copied under `prototype/`):

- `prototype/desktop-1440-lines.png` — desktop 1440 approval render.
- `prototype/mobile-390-lines.png` — mobile 390 approval render.
- `prototype/flowhome-hero-stripes.css` — ship-ready SVG markup and CSS snippet.
- The supplied folder also contained `README.md` and `prompt.md`; the README-mentioned `index.html`, `tablet-768-lines.png`, comparison images and videos were not present in the supplied folder. Tablet 768 and reduced-motion acceptance therefore come from the real docs build/preview; the mockup metadata is `(manual)` because no mockup HTML was present.

## Frame requirements

### Desktop hero 1440

Mockup frame: `desktop-hero-1440`

Reference: `prototype/desktop-1440-lines.png`.

Required elements from the mockup:

- 8 curved SVG paths concentrated top/right inside `.fx-hero`, stroke 1.3px, path opacity 0.18–0.30, gradient `#64d2ff` → `#7cc7ff` → `#2997ff` → `#5e5ce6`, glow `drop-shadow(0 0 6px rgba(80,170,255,.30))`.
- 4 travelling pulse segments (`dash 140/1600`, opacity 0.34, durations 30–42s with staggered delays) and whole-layer drift 38s alternate ±8px/±5px.
- Background wash under the lines at opacity 0.06; diagonal mask keeps lines away from the headline and lede.
- `.fx svg.fx-lines` beats the generic `.fx svg` 18px icon rule; the layer is full-bleed, `pointer-events: none`, `aria-hidden="true"`, `focusable="false"`, with no cursor interaction.
- Hero-only: no lines or wash echo in the bottom CTA.
- Headline, lede, badge, buttons and note keep their existing contrast and readability with no overlap, clipping or horizontal overflow; screenshot from the real docs build/preview.

Production mapping and design decisions: markup inside `.fx-hero` before `.fx-hero-in`; CSS in the scoped style directly after `.fx-hero::before`; verified against the real built site at 1440x1000.

### Tablet hero 768

Mockup frame: `tablet-hero-768`

Reference: real docs build/preview (no tablet render was present in the supplied folder).

Required elements from the mockup:

- Same subtle lines layer and wash remain visible top/right at 768px wide, with `preserveAspectRatio="xMaxYMin slice"` keeping the lines on the right edge.
- Text contrast/readability unchanged; no overlap, clipping or horizontal overflow.
- Screenshot from the real docs build/preview at 768x1024.

Production mapping and design decisions: desktop layer settings apply above the existing 680px mobile breakpoint; verified against the real built site at 768x1024.

### Mobile hero 390

Mockup frame: `mobile-hero-390`

Reference: `prototype/mobile-390-lines.png`.

Required elements from the mockup:

- Layer opacity 0.62, stroke width 1px, `.line-extra` paths hidden (8 visible paths), wash opacity 0.04, `preserveAspectRatio="xMaxYMin slice"` keeps lines on the right edge.
- Text remains readable with unchanged contrast; no overlap, clipping or horizontal overflow.
- Screenshot from the real docs build/preview at 390x845.

Production mapping and design decisions: mobile rules live in the existing `@media (max-width: 680px)` block (adapted from the snippet's 640px query) so the page keeps one mobile breakpoint; verified against the real built site.

### Reduced-motion static hero

Mockup frame: `reduced-motion-static-hero`

Reference: approved design requires static lines with all animation disabled under `prefers-reduced-motion: reduce`.

Required elements from the mockup:

- `prefers-reduced-motion: reduce` disables animation on the wash, `.fx-lines` layer, base paths and pulse paths (`animation-name: none`).
- Static glowing lines remain visible at full desktop settings; no drift or pulse motion.
- Screenshot from the real docs build/preview under reduced motion at 1440x1000.

Production mapping and design decisions: merge into the existing reduced-motion block with selectors that beat `.fx svg.fx-lines` and `.fx-lines path.pulse` specificity; verified with Chromium reduced-motion emulation.

## Decisions

- Original implementation only; no Stripe/ReactBits code or assets. No added JavaScript or dependency; the markup and scoped CSS reuse the existing FlowHome hero palette.
- Markup goes inside `.fx-hero` before `.fx-hero-in`; CSS goes in the scoped style after `.fx-hero::before`. `.fx svg.fx-lines` wins over the generic `.fx svg` icon rule.
- Hero-only: the bottom CTA is untouched (no CTA echo).
- Mobile rules are merged into the existing 680px breakpoint instead of adding a second 640px query; mobile values match the approved design (opacity 0.62, 1px stroke, hidden `.line-extra`, wash 0.04).
- Reduced-motion selectors were strengthened to `.fx svg.fx-lines` and `.fx-lines path.pulse`: the snippet's lower-specificity `.fx-lines` / `.fx-lines path` rules did not override the base animation rules in the built scoped CSS, which verification caught.
- Animations use compositor `transform` for the 38s line drift and 42s wash drift; the 4 pulse paths animate `stroke-dashoffset` (paint-only, no layout) because the approved travelling-dash segments require it. No layout-triggering properties or cursor interaction.
- Light/dark theme and the rest of the page are unchanged.

## Behaviour

| Trigger | Result |
| --- | --- |
| Desktop/tablet page load | Subtle 8-line SVG layer top/right with glow, 4 slow travelling pulse segments, 38s alternating drift, 0.06 blurred wash, diagonal mask away from headline/lede |
| Mobile viewport ≤680px | Layer opacity 0.62, 1px strokes, `.line-extra` hidden, wash 0.04, right-edge slice |
| `prefers-reduced-motion: reduce` | All wash/lines/pulse animations off; static lines remain |
| Pointer/keyboard | `pointer-events: none`, `aria-hidden="true"`, `focusable="false"`; no cursor interaction |
| Bottom CTA | No lines or wash echo; hero-only |

## Design

- Reuses the existing FlowHome hero palette (`#64d2ff`, `#7cc7ff`, `#2997ff`, `#5e5ce6`, cyan/blue glow) and existing scoped style structure; no shared component or token changes.
- Adds one decorative SVG layer and two pseudo-element/keyframe groups scoped to FlowHome; no runtime or webview changes.

## Out of scope

- CTA echo, copy changes, layout changes, media changes or theme changes outside the hero lines/wash.
- New JavaScript, dependencies, extension runtime changes, release or extension publish.
- Rewriting the docs site or refreshing unrelated screenshots.

## Testing

- Layer: documentation site build + browser visual verification (`harness/docs/TESTING.md § Which layer verifies your change?`).
- Proof:
  - `npm run docs:build` (dead-link/build check) passes.
  - Browser verification against `npm run docs:preview` at 1440x1000, 768x1024 and 390x845: lines dimensions, stroke widths, opacities, hidden extra paths on mobile, mask/filter, pointer-events, aria/focusable, CTA absence, zero horizontal overflow, unchanged text colors, zero console errors/failed requests, reduced-motion animation none, `transform` drift + `stroke-dashoffset` pulse keyframes only, no layout shift.
  - Local synthetic performance check (Chromium, localhost preview): CLS 0 with and without lines; LCP hero image 312ms with lines vs 320ms baseline — local synthetic only, not field data.
  - Fresh screenshots under `specs/224-docs-hero-alive-lines/acceptance/docs-hero-alive-lines/` with `npm run acceptance:verify -- specs/224-docs-hero-alive-lines/acceptance/docs-hero-alive-lines.md`.
  - `npm run gate` (full tier because `docs/site/` is code-tier; documentation tier is not selected by validation.json for `.vue` changes).
- Pre-gate commands, measurements, performance method/limits and screenshot review: `specs/224-docs-hero-alive-lines/verification.md`; gate/finish results and queue timings are recorded in the session report.

## Files

| File | Role |
| --- | --- |
| `docs/site/.vitepress/theme/FlowHome.vue` | Hero SVG markup and scoped CSS for subtle alive lines, wash, mobile and reduced-motion rules |
| `specs/224-docs-hero-alive-lines/spec.md` | Spec and frame requirements |
| `specs/224-docs-hero-alive-lines/acceptance/docs-hero-alive-lines.md`, `.frames.json`, `.evidence.json` | Frame checklist, manifest and verification evidence |
| `specs/224-docs-hero-alive-lines/acceptance/docs-hero-alive-lines/*.png` | Fresh real-build screenshots (desktop, tablet, mobile, reduced motion) |
| `specs/224-docs-hero-alive-lines/prototype/*` | Supplied prototype renders and CSS snippet reference |
| `specs/224-docs-hero-alive-lines/verification.md` | Commands, results, performance notes and queue metrics |
