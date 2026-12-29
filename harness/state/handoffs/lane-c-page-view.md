# 2026-12-29 - Lane C page-view (spec 242-page-view)

Implemented the approved simpler page-view feature end to end on branch `lane-c/page-view` (base `origin/develop` `5c697c8`).

## Commits (pushed to `origin lane-c/page-view`)

- `111d867` feat(page-view): opt-in stacked page view with frontmatter toggle
- `caabe33` feat(page-view): page breaks and Word footer numbers in export
- `5c4f7f1` docs(page-view): document page view and finalize spec evidence

## What shipped

- Opt-in frontmatter `page-view: true` + `view.pageView` toolbar toggle beside Present (writes/deletes only that key via byte-preserving frontmatter edit; toggle off deletes key).
- ProseMirror decorations (reusing `isPresentationSlideBoundary("hr", ...)`) stack content-height pages with page labels, full-bleed desk divider bands, hidden leading dividers (no page 0), visible empty pages for consecutive dividers; divider stays a real editable node for Backspace/Undo.
- Page view and presentation are mutually exclusive; Focus can combine; presentation event wiring added.
- Export follows the frontmatter switch: Word top-level rules → page breaks, `footer:true, pageNumber:true`; leading/trailing/consecutive breaks collapse (no blank pages); PDF gets break CSS; no-divider/off output unchanged. PDF page numbers intentionally omitted (no new dependency).
- Docs updated: `docs/site/02.writing/01.writing.md` (Page view section, authored vs physical page numbers) and `docs/site/06.integrations/01.git-and-export.md`.

## Tests run

- `npx jest src/__tests__/features/pageView.test.tsx` — 12 passed (layout, labels, leading/empty dividers, delete+undo, toggle events/byte restore, focus combine, presentation exclusion).
- `npx jest src/__tests__/features/pageViewExport.test.ts src/__tests__/features/exportStyles.test.ts src/__tests__/integration/docx-export-fidelity.test.ts --runInBand` — 40 passed (split/collapse, no-divider identical, PDF CSS, real DOCX OOXML two page breaks + footer PAGE field).
- Toolbar/appcommand/frontmatter/presentation suites — focused runs passed (including `pageView`, `appCommands`, `webview/toolbar`, `presentation`, `presentationStage`, `frontmatterService`); toolbar layout Playwright spec lists updated but not run.
- `npm run build:debug` — passed.
- `npm run lint:all` — passed (all 21 checks).
- `npm run gate` — `build:debug` and `lint:all` passed; full Jest halted on 4 unrelated suites (`cli/mcp`, `cli/cli`, `sheetHandler`, `sheetWrite`), so later gate levels did not run. Re-run gate; if those still fail on develop they are pre-existing/environmental.

## Residuals

- Light/dark Playwright screenshot evidence was not captured (no page-view harness entry); CSS/JS covered by Jest + production build.
- PDF page numbers omitted by decision; page breaks covered by CSS assertion only (not an end-to-end Chrome PDF run).
- Provisional spec number `242` may need renumbering at finish if another lane took it.

## Exact next step for finish-token holder

1. `npm run gate` on `lane-c/page-view` (investigate/confirm the 4 unrelated Jest suites if they still fail).
2. Merge `lane-c/page-view` into `develop` via `npm run feature:finish` (do not force-push); add/record spec 242 cost row if required, renumber spec if collided.
3. Push `develop`; no publish/release.
