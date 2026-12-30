# Feature Specification: page-alert-fill-fix

**Spec**: `259-page-alert-fill-fix`
**Mockup**: `(manual)`
**Created**: 2026-12-30
**Status**: Implemented (2026-12-30)
**Workflow**: spec-kit
**Surfaces**: `src/webview/extensions/githubAlerts.ts`, `src/webview/extensions/githubAlerts.css`, `src/__tests__/playwright/page-view-alerts.spec.ts`, `src/__tests__/playwright/review-comments.spec.ts`, `specs/259-page-alert-fill-fix/evidence/`, `harness/state/escaped-defects.json`, `CHANGELOG.md`, `docs/site/02.writing/01.writing.md`
**Default state**: On by default — GitHub alerts render with their type fill and hue border in Page view and continuous view; no setting or feature flag.
**Visual evidence**: `specs/259-page-alert-fill-fix/evidence/alerts-pageview-on-700-light.png`, `specs/259-page-alert-fill-fix/evidence/alerts-pageview-on-700-dark.png`, `specs/259-page-alert-fill-fix/evidence/alerts-pageview-on-1280-light.png`, `specs/259-page-alert-fill-fix/evidence/alerts-pageview-on-1280-dark.png`, `specs/259-page-alert-fill-fix/evidence/alerts-pageview-off-700-light.png`, `specs/259-page-alert-fill-fix/evidence/alerts-pageview-off-700-dark.png`, `specs/259-page-alert-fill-fix/evidence/alerts-pageview-off-1280-light.png`, `specs/259-page-alert-fill-fix/evidence/alerts-pageview-off-1280-dark.png`
**Distinct from**: review comments by a solid 3px type-hue left border, flat type-tinted fill, header icon/label and properties chip versus the dashed amber comment card and inline pill; plain blockquotes stay unfilled with a neutral border.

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

- **Goal**: fix the Page-view alert fill residual reported after spec 257: NOTE/WARNING/CAUTION alerts lose their tint fill and hue border in Page view because `.page-view-node` overrides the alert node's background, border and padding.
- **Scope**: alert node-view DOM/CSS split into outer page segment and inner alert card, regression/evidence browser check covering NOTE/WARNING/CAUTION in light/dark, narrow/wide, Page view on/off, screenshots viewed, spec/harness/docs/CHANGELOG updates, flow-review and gate.
- **Assumptions / exclusions**: no merge to `develop`, publish, version bump or `.env` read; alerts stay within page content lines and keep the Page-view page side borders/padding; plain blockquotes and code blocks remain separate Page-view residuals; Markdown serialization and export are unchanged.
- **Confirmed paraphrase**: fix the NOTE/WARNING alert fill residual from spec 257 with the same outer page-segment / inner card split used for review comments, prove it in Playwright and screenshots across the requested matrix, push branch `page-alert-fill-fix`, do not merge or publish.

## Approaches considered

- **Option 1 — raise specificity on `.github-alert` in Page view.** Rejected: overriding the page-segment rule on the same outer element breaks the continuous page sheet (padding, side borders and background) or makes the alert fill span the page edge instead of sitting inside the page content lines.
- **Option 2 — exclude alerts from `.page-view-node`.** Rejected: alerts would render outside the page's clamp padding and side borders, losing page containment and continuity with adjacent blocks.
- **Chosen — inner `.github-alert-card` wrapper inside the existing `.github-alert` node view.** The outer blockquote remains the `.page-view-node` sheet segment in Page view; the inner card owns tint fill, 3px hue border, radius and padding in both views, matching the review-comment solution from spec 257.

## Problem

Page view decorates every top-level block with `.page-view-node` and applies page background, clamp padding and 1px page side borders at higher specificity than `.markdown-editor .github-alert`. NOTE and WARNING callouts therefore rendered as plain page blocks (white/page background, lost hue border) instead of tinted alerts in Page view. The card surfaces also had to stay within the page content lines rather than spanning the page edge.

## User scenarios

- As a writer reading in Page view, I see NOTE, WARNING and CAUTION callouts keep their type tint and hue border inside the page lines in light and dark themes, at narrow and wide pane widths.
- As a writer switching Page view off, I see the same callouts keep the same fill and border in continuous view.
- As a maintainer, the callout type switch, properties card, Markdown round-trip and exports keep working unchanged.

## Requirements

- **FR-001**: GitHub alerts (NOTE, WARNING, CAUTION and the other types) keep their type tint background, 3px solid type-hue left border, radius and internal padding in Page view on and Page view off, light and dark, narrow and wide; in Page view the alert card sits inside the page content lines while the outer page segment keeps the page background, clamp side padding and 1px page side border; callout properties, type switching, Markdown serialization and HTML/DOCX/PDF exports stay unchanged.
- **FR-002**: Playwright `page-view-alerts.spec.ts` measures the real combined webview CSS and Note/Warning/Caution alerts for expected fill, hue border color/width and horizontal containment in all requested combinations (light/dark, 700/1280 widths, Page view on/off), and an opt-in acceptance capture writes eight screenshots for viewing.
- **FR-003**: Spec 259 artifacts (spec, plan, tasks, checklist, review, evidence), escaped-defect log entry, CHANGELOG/user docs, flow-review artifact, full `npm run gate` stamp and session handoff exist; branch `page-alert-fill-fix` is pushed without merging to `develop`, publishing, bumping the version or reading `.env`.

## Clarifications

- **Other card-like Page-view blocks**: this spec fixes GitHub alerts only; plain blockquotes and code blocks remain separate residuals from spec 257.
- **Visual target**: alerts keep their existing continuous-view card look inside the page lines in Page view, not a new alert design.
- **Evidence matrix**: eight editor screenshots cover NOTE/WARNING/CAUTION together across light/dark, 700/1280 widths and Page view on/off.

## Acceptance criteria

- **AC-001** (Journey, FR-001, FR-002): Playwright asserts NOTE, WARNING and CAUTION cards in Page view have the expected per-type fill (not transparent/editor background), a 3px solid expected hue left border, and card left/right inside the sibling paragraph's page content lines; Page view off keeps the same fill/border inside the editor; all states pass for light/dark and 700/1280 widths.
- **AC-002** (FR-002): The eight evidence screenshots exist under `specs/259-page-alert-fill-fix/evidence/` and are personally viewed showing all three alerts filled, bordered and contained on page lines when Page view is on.
- **AC-003** (FR-003): Spec artifacts, escaped-defect entry, docs/CHANGELOG, flow-review `review.md`, focused test results, full gate stamp and handoff exist; branch is pushed without merge, publish, version bump or `.env` access.

## Out of scope

- Merging to `develop`, releasing/publishing, version bumps, reading `.env`, editing other lanes' worktrees.
- Fixing plain blockquotes or code blocks in Page view; changing alert colors, export styling, callout properties or Markdown syntax.

## Testing

- Layer: Playwright browser harness for computed fill/border/geometry across the requested matrix and evidence capture; focused Jest for alert header/properties and CSS contract checks; full `npm run gate`.
- Proof: `FLOW_PW_PORT=<free> npx playwright test src/__tests__/playwright/page-view-alerts.spec.ts src/__tests__/playwright/review-comments.spec.ts src/__tests__/playwright/content-rhythm.spec.ts src/__tests__/playwright/block-properties-card.spec.ts` (AC-001, AC-002); `npm run gate` (AC-001, AC-002, AC-003).

## Files

| File | Role |
| --- | --- |
| `src/webview/extensions/githubAlerts.ts` | node view outer page segment plus inner `github-alert-card` wrapper |
| `src/webview/extensions/githubAlerts.css` | reset outer alert style; card owns fill, hue border, radius and padding |
| `src/__tests__/playwright/page-view-alerts.spec.ts` | computed fill/border/containment matrix and evidence capture |
| `src/__tests__/playwright/review-comments.spec.ts` | update alert computed-style selector to the inner card |
| `specs/259-page-alert-fill-fix/evidence/*` | eight harness screenshots across theme, width and Page view state |
| `harness/state/escaped-defects.json` | linked regression-test entry for the Page-view alert residual |
| `CHANGELOG.md`, `docs/site/02.writing/01.writing.md` | user-facing changelog and Page-view note |
| `specs/259-page-alert-fill-fix/{spec,plan,tasks,checklist,review}.md` | spec artifacts |
