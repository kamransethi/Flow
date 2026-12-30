# Implementation Plan: page-alert-fill-fix

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-30

## Approach

- Reproduce first with a Playwright check on the real combined webview CSS and Page-view feature; before the fix the alert node has no inner card and `.page-view-node` overrides the outer fill/border/padding.
- Split the GitHub alert node view DOM like the review-comment card from spec 257: outer `.github-alert` blockquote stays the page-view sheet segment; an inner `.github-alert-card` holds the type fill, 3px hue left border, radius, padding and line-height.
- Reset the outer `.github-alert` blockquote base styling in `githubAlerts.css` so continuous view and Page view both keep the card surface inside the sheet; keep the type custom properties on `.github-alert-*` so they inherit into the card.
- Update the existing review-comment Playwright selector to measure `.github-alert-card`, add `page-view-alerts.spec.ts` with NOTE/WARNING/CAUTION computed fill/border/containment across light/dark, 700/1280 widths and Page view on/off, plus opt-in evidence capture.
- Capture and view the eight screenshots, update escaped-defects/CHANGELOG/docs, run focused tests, flow-review and the full gate, then push the branch without merging or publishing.

## Architecture and contracts

- No new webview message type, host setting, storage, parser or serializer change.
- The outer `.github-alert` element keeps its classes and `data-alert-type`, so callout properties, block commands, export selectors and Markdown round-trip stay unchanged; only the editor node view inserts `.github-alert-card` around the header and content.
- `renderHTML` and export styles are untouched; the inner wrapper is editor-only DOM.

## Files and layers

- `src/webview/extensions/githubAlerts.ts`: wrap header and content in `.github-alert-card` inside the existing node view — Jest DOM/header tests + Playwright.
- `src/webview/extensions/githubAlerts.css`: outer reset and inner card styling — Playwright computed-style assertions + CSS token lint.
- `src/__tests__/playwright/page-view-alerts.spec.ts`: computed-style matrix and screenshot capture — Playwright.
- `src/__tests__/playwright/review-comments.spec.ts`: alert selector now queries the inner card — Playwright regression.
- `specs/258-page-alert-fill-fix/*`, `harness/state/escaped-defects.json`, `CHANGELOG.md`, `docs/site/02.writing/01.writing.md`: artifacts/evidence/docs — spec, docs and harness lint/gate.

## Risks and out of scope

- The editor DOM gains one wrapper div; existing selectors target `.github-alert` / `.github-alert-content`, so properties card anchoring and content editing keep working (verified by focused Playwright).
- Alert spacing between header and content relies on existing `.github-alert-content` margin reset; verified by content-rhythm and screenshots.
- Plain blockquotes and code blocks remain Page-view residuals from spec 257; no merge to `develop`, publish, version bump or `.env` access.
