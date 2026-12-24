# Visual Playwright review: docs-site-dark-theme

**Date**: 2026-12-24
**Target**: production docs build served with `npm run docs:preview` at `http://localhost:4319/Flow/`
**Method**: Playwright (Microsoft Edge channel) visual and flow review across 15 routes at desktop 1440x900 and mobile 390x844, plus a motion-enabled pass for the home-page demo videos. The review checked console errors, page errors, failed requests and HTTP >= 400 responses, horizontal overflow and clipped text, broken images, image brightness/white-pixel share, computed dark surfaces, install tabs, OS tab, copy feedback, search dialog, docs image lightbox, home -> docs -> get-started navigation, mobile navigation and video playback.

## Routes covered

`/`, `/docs/`, `/docs/start/get-started`, `/docs/start/feature-tour`, `/docs/writing/writing`, `/docs/diagrams/diagrams`, `/docs/documents/office-files`, `/docs/documents/forms-and-outlines`, `/docs/ai/ai`, `/docs/ai/agent-tools-and-cli`, `/docs/knowledge/knowledge-and-views`, `/docs/integrations/git-and-export`, `/docs/reference/settings-and-privacy`, `/docs/reference/keyboard-shortcuts`, `/releases/`.

## Findings and fixes

- **Mostly-white screenshots (fixed)**: the light-theme review flagged `landing/diagrams-poster.webp`, `landing/forms.webp`, `writing-blocks.webp`, `diagrams-bpmn.webp`, `forms.webp` and `settings-ai.webp` with luma > 0.9. All feature-tour media was recaptured in VS Code `Default Dark Modern` with Flow `theme: dark` and `themePreset: cupertino-crisp`; poster/video fades now use a dark colour. The final review flags zero mostly-white landing or docs screenshots.
- **Forms/outlines feature pair cropping (fixed)**: the two side-by-side screenshots were cropped to the left edge of the VS Code window. `.fx-media-pair img` now uses `object-position: top center` so the form and outline content stay in frame.
- **Search check timing (review script)**: pressing Ctrl+K before Vue hydration missed the shortcut listener. Clicking the real search button after hydration opens the dark search dialog with 16 results for `diagrams`; no product defect.
- **Built link URLs**: VitePress emits `/docs/start/get-started.html` in preview; the clean URL `/docs/start/get-started` redirects/resolves to the same page. Navigation flow passes.

## Final results

- **Issues**: 0 (desktop and mobile).
- **Console, page and request errors**: 0 desktop, 0 mobile, 0 video errors.
- **Layout**: no horizontal overflow and no clipped headings, links, buttons or paragraphs on any route at either viewport.
- **Assets**: every image loaded; no image flagged as mostly white; three demo videos (`writing.mp4`, `diagrams.mp4`, `office.mp4`) ready and advancing (1280x774, readyState 4, not paused).
- **Dark surfaces**: body `rgb(0, 0, 0)`, nav `rgba(22, 22, 23, 0.82)`, sidebar `rgb(0, 0, 0)`, home feature card `rgb(17, 17, 19)`, headings `rgb(245, 245, 247)`, body text `rgb(209, 209, 214)`.
- **Flow checks**: all four install tabs switch and select correctly; install-script OS toggle produces the Windows `install.ps1` command; copy button shows `Copied`; docs image lightbox opens and closes; search opens and returns 16 results; home -> docs -> get-started navigation works; mobile menu opens and navigates to docs.
- **Visual review**: home hero, feature cards, feature tour, install panel, open-source card, docs cards and CTA read well in both viewports; docs pages have legible typography, dark tables/callouts/code blocks and the sidebar/aside hierarchy; install, docs home and mobile menu are coherent. Office/PDF/HTML-outline viewer content is a white document page inside the dark VS Code shell, which is expected.

## Evidence screenshots

| View | Screenshot |
| --- | --- |
| Landing desktop | ![Landing page desktop](review/desktop-home.webp) |
| Documentation home desktop | ![Documentation home desktop](review/desktop-docs-home.webp) |
| Docs page desktop | ![Writing docs page desktop](review/desktop-writing.webp) |
| Search dark dialog | ![Search dialog](review/desktop-search.webp) |
| Landing mobile | ![Landing page mobile](review/mobile-home.webp) |
| Mobile menu | ![Mobile navigation menu](review/mobile-home-nav.webp) |
| Documentation home mobile | ![Documentation home mobile](review/mobile-docs-home.webp) |
| Docs page mobile | ![Writing docs page mobile](review/mobile-writing.webp) |
