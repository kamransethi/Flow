# Implementation Plan: page-view

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-29

## Approach

- Reuse `isPresentationSlideBoundary("hr", ...)` from `src/webview/utils/presentationPanels.ts` in a pure page plan; a ProseMirror plugin adds node decorations (page slices, divider band) and widget decorations (page labels / empty-page cards).
- Frontmatter `page-view: true` drives the feature through a `frontmatterChanged` extension event; `view.pageView` toggles it via the existing `flowPropertyChange` event so save stays byte-preserving.
- Export splits top-level PM children at horizontal rules, joins non-empty pages with a page-break element, and enables Word footer page numbers only when `page-view` is true.

## Architecture and contracts

- Webview ↔ host: no new message types; reuses `flowPropertyChange` and `frontmatterChanged` extension events (typed in `extensionEventBus.ts`).
- Export: `payload.frontmatter` read with `isPageViewEnabled`; `buildExportHTML` gains an optional page-view flag for PDF break CSS; `getDocxDocumentOptions` gains an optional page-view flag for `footer`/`pageNumber`.
- Editor state: no persistence beyond the authored frontmatter key.

## Files and layers

- `src/shared/pageView.ts` + `src/features/pageViewExport.ts`: pure helpers; Jest unit/integration.
- `src/webview/features/pageView.ts`, `src/webview/features/pageView.css`, toolbar/command/event wiring: Jest editor + toolbar tests; Playwright layout/screenshot if feasible.
- `src/features/documentExport.ts`, `src/features/exportStyles.ts`: Jest export tests + real `@turbodocx/html-to-docx` OOXML tests.

## Risks and out of scope

- Word page-break handling and footer behavior verified against the installed library in OOXML tests.
- PDF page numbers omitted without a new dependency; page breaks rely on Chrome print CSS.
- No fixed paper dimensions or auto-pagination.
