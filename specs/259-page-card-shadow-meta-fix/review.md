# Review — spec 259 page card shadow/meta fix

## Reviewed scope

- Base SHA: `9bc9b1d` (fresh `origin/develop`); worktree `page-card-shadow-meta-fix` on MacBook.
- Changed files: `src/webview/core/pageViewPlugin.ts`, `src/webview/features/pageView.css`, `src/__tests__/features/pageView.test.tsx`, `src/__tests__/e2e/43-page-view.spec.ts`, fixtures `page-view.md` and `page-view-single.md`, `specs/259-page-card-shadow-meta-fix/*`, `docs/site/02.writing/01.writing.md`, `CHANGELOG.md`.
- No `src/shared/`, `harness/`, `.opencode/agents/` or security/trust-boundary files changed, so no mandatory independent flow-review reviewer was required; self-review below.

## Findings

- **Fixed** — `pageViewPlugin.ts` footer widget key originally omitted numbered/plain state; the real editor could reuse a plain footer from the initial tokenless state for page 1 while later pages showed labels. Key now includes `numbered|plain`; E2E now asserts 3 labels in the real VS Code editor.
- **Fixed** — zero-token break-free documents still auto-paginated from spec 245; `computePageViewLayout` now runs auto-pagination only when an authored `\newpage` item exists, and decorations emit no marker/gap/label for a single page; tests assert empty labels and one card/footer.
- **Accepted** — a leading-only `\newpage` token counts as a document token for numbering even though it creates no page 0; documented as an edge case in the plan.
- **Accepted** — shadow continuity across page segment siblings relies on matching `--elev-1`/backgrounds and `clip-path`; real Electron screenshots show no seams or interior bands at break gaps.

## Tests and residual risk

- Focused Jest `src/__tests__/features/pageView.test.tsx` 26/26; E2E `src/__tests__/e2e/43-page-view.spec.ts` 2/2 on MacBook; both evidence screenshots personally viewed.
- Residual: dark-theme screenshot not captured (light minimum met); authoritative full gate and serial finish pending on APPSERV per lane brief. Mac preview build required `FLOW_SKIP_OFK_CANVAS=1` because the OpenFlowKit checkout is absent on this Mac.
