# Feature Specification: page-card-shadow-meta-fix

**Spec**: `259-page-card-shadow-meta-fix`
**Mockup**: `(manual)`
**Created**: 2026-12-30
**Status**: In validation (local focused checks green; awaiting serial finish token and APPSERV full gate)
**Workflow**: spec-kit
**Surfaces**: Markdown editor Page view (`src/webview/core/pageViewPlugin.ts`, `src/webview/features/pageView.css`), Properties panel alignment, Word/PDF export unchanged
**Default state**: Page view is on by default; a note with `\newpage` renders shadowed numbered page cards with numbers bottom-center, and a note with no `\newpage` token renders one unnumbered shadowed card with no pagination marks or gaps; no new setting or flag.
**Visual evidence**: `specs/259-page-card-shadow-meta-fix/evidence/page-card-multipage-light.png`, `specs/259-page-card-shadow-meta-fix/evidence/page-card-single-light.png`
**Distinct from**: spec 256 flat pages by restoring one elevation card per page and moving the meta/pills row inside the top of the first page (not flat, not a label above page 1), and distinct from the spec 245 automatic-pagination amendment by keeping a break-free note as one unnumbered card with no pagination signs at all.

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: Restore the production Page view look after the spec 256 flat-pages correction: shadowed page cards, meta row (date/read-time/pills) inside the top of the first page aligned with the Properties panel top, page numbers at the bottom center of each page, and no pagination signs when the note has no `\newpage` token.
- **Scope**: CSS/layout/decorations only in `pageViewPlugin.ts` and `pageView.css`, plus focused Jest/E2E tests, spec artifacts, evidence screenshots, docs and CHANGELOG. No behaviour change to `\newpage` splitting/removal or Word/PDF export.
- **Assumptions / exclusions**: `\newpage` splitting, Backspace/Delete removal and export stay as specified in spec 256; toolbar stays flat; Properties panel shadow unchanged; dark screenshot and APPSERV gate deferred to finish; no publish or merge now.
- **Confirmed paraphrase**: Kamran corrected the spec 256 flat-page advice (2026-12-30): page cards have a shadow, meta/pills sit inside the top of the first page, Properties has a shadow with its top aligned to the page top; amendment 09:59 EST puts page numbers at the bottom center of each page and removes all page numbers/pagination signs for a note with no `\newpage` token.

## Approaches considered

- **Option 1**: Keep the old page-level side-only shadow and position the meta row above the page card (spec 245). Rejected: meta remains outside the page and its top does not align with Properties.
- **Option 2**: Wrap the meta bar and every page in new wrapper DOM nodes. Rejected: touches ProseMirror decoration/editor structure and selection/export seams for a purely visual fix.
- **Chosen**: Keep the existing page-segment DOM. Style the meta bar as the first page card's top band, clip per-block shadows so only the page start/top exposes top elevation and a footer band exposes bottom elevation, place the page number in that footer (styled bottom-center), keep `\newpage` paragraphs as flat gaps, and skip markers/numbering plus auto-pagination in a break-free document.

## Problem

After spec 256 pages were flat and the meta row sat above the page with a top `Page 1` label; the page top did not align with the Properties panel top. Kamran corrected the earlier flat-page instruction, and the 09:59 EST amendment moved numbers to the bottom center of each page and required a note with no `\newpage` token to look like an ordinary single page with no page numbers or pagination signs.

## User scenarios

- As a writer opening a multi-page note (`\newpage`), I see shadowed page cards, the date/read-time/pills row inside the top of page 1 aligned with the Properties panel, `Page N` at the bottom center of every page, and flat gaps with no extra shadowed bands at each break.
- As a writer opening a note with no `\newpage` token, I see one ordinary shadowed page card with the meta row inside the top and Properties aligned, and no page number or pagination marker anywhere.
- As a writer with Properties closed in a narrow window, the cards stay within the editor desk without horizontal overflow, overlap or clipping.
- As a writer, toolbar stays flat, Properties keeps its shadow, `\newpage` splitting/removal still works, and Word/PDF export is unchanged.

## Requirements

- **FR-001**: Page view renders each page as a card with one elevation shadow (`--elev-1`) and the meta row as the top band of the first page card (same width, contiguous); the toolbar stays flat and Properties keeps its unchanged shadow.
- **FR-002**: The meta row (date/read-time/pills) sits inside the top of the first page; the first-page top edge aligns exactly with the Properties panel top when Properties is open, and Properties closed plus narrow width has no horizontal overflow, clipping, overlap or gap inside the first card.
- **FR-003**: `\newpage` breaks remain flat desk gaps with no extra shadowed panel bands or nested-card look; empty authored pages stay empty shadowed cards with their page number.
- **FR-004**: When the document contains at least one `\newpage` token, each page carries `Page N` at its bottom center inside the page card (not a top/gap label); empty authored pages are numbered too.
- **FR-005**: When the document contains no `\newpage` token, Page view renders one unnumbered shadowed card with the meta row inside the top and Properties aligned: no page numbers, no pagination gaps/markers, and no automatic pagination splitting the note.
- **FR-006**: `\newpage` splitting, Backspace/Delete break removal with Undo, `---` inner dividers, marked-token handling and Word/PDF export behaviour are unchanged.
- **FR-007**: Focused Jest/E2E tests, real MacBook VS Code Electron evidence screenshots viewed by the agent, docs and CHANGELOG are updated; authoritative full gate runs on APPSERV at serial finish.

## Clarifications

- Amendment 2026-12-30 09:59 EST (Kamran): page number at bottom center of each page supersedes the earlier top/gap label placement (Page 1 inside/overlaid or omitted); alignment of page top with Properties top still required.
- Amendment item 6: a zero-`\newpage` note has no signs of pagination at all, so automatic pagination is gated on the presence of an authored `\newpage` token; once a note has a token, existing long-run automatic pagination still applies.
- No new `\newpage` insertion UI or export changes in this fix.

## Acceptance criteria

- **AC-001** (Journey, FR-001, FR-002, FR-003, FR-004): Real VS Code Electron on MacBook (`page-view.md`, light) shows flat toolbar, shadowed page cards, pills/date/read-time meta inside the top of page 1 with page top equal to Properties panel top, `Page 1`/`Page 2`/`Page 3` bottom-center inside each page, and flat break gaps with no panel bands; verified by E2E `43-page-view.spec.ts` and viewed screenshot `specs/259-page-card-shadow-meta-fix/evidence/page-card-multipage-light.png`.
- **AC-002** (Journey, FR-001, FR-002, FR-005): Real VS Code Electron on MacBook (`page-view-single.md`, light, long note with no `\newpage`) shows one unnumbered shadowed card with meta/pills inside the top and Properties aligned, no `Page N` anywhere and no pagination markers/gaps; verified by E2E `43-page-view.spec.ts`, Jest `pageView.test.tsx`, and viewed screenshot `specs/259-page-card-shadow-meta-fix/evidence/page-card-single-light.png`.
- **AC-003** (FR-002): With Properties closed and the window narrowed below 1000px, E2E geometry asserts no horizontal overflow, meta and footer inside the desk, meta content fits, and meta/footer widths match the first page card.
- **AC-004** (FR-003, FR-006): Jest `pageView.test.tsx` keeps `\newpage` splitting, leading/consecutive/trailing page rules, Backspace/Delete removal with Undo, `---` inner dividers and marked-token handling; export Jest suite remains unchanged and passing.
- **AC-005** (FR-007): Spec/plan/tasks/checklist and docs/CHANGELOG updated; focused Jest, build and affected lint checks pass on MacBook; branch pushed from MacBook; APPSERV full gate and serial finish tracked as the final pending task.

## Out of scope

- Merging to `develop` or pushing `develop` before the serial finish token; publish/release or version bump.
- Changing Word/PDF export, `\newpage` insertion UI, presentation mode, or the Properties panel shadow.
- Dark-theme evidence screenshot (light evidence minimum met; dark deferred as cheap optional residual).

## Testing

- Layer: Jest editor/feature tests (`src/__tests__/features/pageView.test.tsx`) for layout gating, labels/footer placement, zero-token no-pagination, removal; real VS Code Electron E2E (`src/__tests__/e2e/43-page-view.spec.ts`) for geometry, computed styles, narrow width and screenshots; build + lint on Mac; authoritative full gate on APPSERV at finish.
- Proof: `npx jest src/__tests__/features/pageView.test.tsx`; `FLOW_CAPTURE_ACCEPTANCE=specs/259-page-card-shadow-meta-fix/evidence npm run test:e2e -- src/__tests__/e2e/43-page-view.spec.ts`; `npm run build:debug`; `npm run lint:all`; docs/specs/acceptance lint; `npm run gate` on APPSERV at finish.
- Focused results: pageView Jest 26/26 passed; E2E 43-page-view 2/2 passed on MacBook; both evidence screenshots viewed.

## Files

| File | Role |
| --- | --- |
| `src/webview/core/pageViewPlugin.ts` | Gate auto-pagination on authored break; bottom-center footer page numbers; zero-token single card; empty page labels |
| `src/webview/features/pageView.css` | Meta top band, one elevation shadow per page, flat break gaps, bottom footer, hidden first-page label removal, empty card |
| `src/__tests__/features/pageView.test.tsx` | Layout gating, labels/footer, zero-token and removal tests |
| `src/__tests__/e2e/43-page-view.spec.ts` | Real Electron geometry/styles/screenshots for multi-page and zero-token notes |
| `src/__tests__/e2e/fixtures/page-view.md` | Neutral multi-page Launch Checklist fixture with meta pills |
| `src/__tests__/e2e/fixtures/page-view-single.md` | Neutral zero-`\newpage` Q1 Roadmap fixture with meta pills |
| `specs/259-page-card-shadow-meta-fix/evidence/` | Viewed light-theme real VS Code screenshots |
| `docs/site/02.writing/01.writing.md` | Page view docs updated for shadow/meta/bottom numbers and zero-token behaviour |
| `CHANGELOG.md` | Fixed entry for the restored page card look and numbering rules |
