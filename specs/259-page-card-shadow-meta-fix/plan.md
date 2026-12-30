# Implementation Plan: page-card-shadow-meta-fix

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-30

## Approach

- Style `.editor-meta-bar` in Page view as the top band of the first page card: same `--editor-bg`, side/top border, top radius, `--elev-1` shadow and horizontal padding as page blocks, clipped so its bottom shadow does not show; set `.editor-paper` and `.markdown-editor` wrappers borderless/transparent/padding-free so the meta top equals the page card top and aligns with the Properties panel top (both sit one `--space-12` below the editor layout top).
- Keep `.page-view-node` as page segments: each carries side borders/background/`--elev-1` clipped to the side edges only; the page start exposes the top shadow/border/radius (except the first page, which continues the meta band).
- Add a ProseMirror widget footer after each non-empty page's last block: `.page-view-page-footer` closes the page card's bottom border, radius, bottom shadow and holds the centered `Page N` label when the document has a `\newpage` token. Footer widget keys include numbered/plain mode so ProseMirror does not reuse a stale plain footer when a token arrives.
- Gate automatic pagination in `computePageViewLayout` on the presence of an authored `\newpage` item; a break-free document is a single page with one unlabeled footer and no marker/gap decorations. Keep `\newpage` paragraphs as the existing flat desk gap; add a `--space-24` gap widget only before auto-paginated pages inside a token-bearing document.
- Keep empty authored pages as `.page-view-empty-page` cards with the label bottom-center, and remove the old top/gap label marker logic.
- Update Jest editor/feature tests and the real Electron E2E spec with geometry/style assertions and evidence capture; update docs/CHANGELOG; keep the authoritative full gate for APPSERV at finish.

## Architecture and contracts

- No message, schema, setting, persistence or export change. Only Page view decoration DOM/CSS changes; ProseMirror node structure and `\newpage` token semantics are unchanged.
- `computePageViewLayout` pure contract: authored breaks still split pages and leading breaks never create page 0; auto-pagination only runs when at least one authored `\newpage` item exists. Existing tests updated for the new zero-token contract.
- Footer widget placement uses existing ProseMirror `Decoration.widget` at the last content node's end; `page-view-footer-<n>-<numbered|plain>` keys prevent stale DOM reuse.
- CSS tokens only (`--elev-1`, `--editor-bg`, `--color-border`, spacing/radius tokens); no raw colours/shadows.

## Files and layers

- `src/webview/core/pageViewPlugin.ts` — layout gating, footer/gap/empty-page decorations (Jest feature layer + E2E).
- `src/webview/features/pageView.css` — meta band, page segment clip, footer, flat break gap, empty card (Jest + E2E computed styles).
- `src/__tests__/features/pageView.test.tsx` — pure layout and jsdom editor tests.
- `src/__tests__/e2e/43-page-view.spec.ts` + fixtures `page-view.md`, `page-view-single.md` — real VS Code Electron geometry/screenshot proof.
- `specs/259-page-card-shadow-meta-fix/*`, `docs/site/02.writing/01.writing.md`, `CHANGELOG.md` — artifacts and user docs.

## Risks and out of scope

- `.page-view-node` shadow clipping relies on per-block `clip-path` and a footer band; long token-bearing documents with auto-paginated pages use the same footer so their bottom card edge stays intact.
- A leading-only `\newpage` token still counts as an authored token for numbering; breaks themselves never create page 0.
- No merge/push to `develop`, publish/version bump, export change, or dark screenshot in this step; full gate runs on APPSERV at finish per lane brief.
