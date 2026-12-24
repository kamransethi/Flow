---
id: "0030"
title: "Documentation validation tier"
status: active
date: 2026-12-21
amends: ["0022"]
related: ["0019", "0025", "0029"]
---

# ADR 0030 — Documentation validation tier

## Rule

The factory stays on local runners with no CI; cost effectiveness comes from path-scoped validation tiers.

- **Documentation tier.** When every file a branch changed is documentation — any `.md` file, anything under `specs/`, `docs/adr/` or `harness/state/` — `harness/lib/validation.js` selects the `documentation` tier from `harness/config/validation.json` instead of the always-on levels. The gate then runs only the documentation levels: `lint:docs`, `lint:specs`, `lint:acceptance`, `lint:evals`, `lint:adr-catalog` and `test:harness` (Jest over `harness/tests`).
- **Full gate unchanged for code.** A change touching any other file (including `docs/site/` sources and `harness/**` scripts) keeps the always levels (`build:debug`, `lint:all`, `test`, `test:playwright:smoke`, `test:e2e:smoke`) plus the UI rule `test:visual` for `src/webview/` and `src/shared/`. An empty diff (no branch changes) keeps the always levels.
- **The stamp records the tier.** `harness/lib/gate.js` writes `tier: "documentation" | "full"` beside the per-level results on the clean HEAD it passed; `finish-feature` still trusts a stamp only for that HEAD and required levels.

## Enforcement

`harness/tests/validation.test.ts` covers documentation detection, the tier selection and the documentation levels; `harness/tests/gate.test.ts` covers a documentation-only branch running only the documentation levels and the stamp recording the tier. `npm run lint:all` includes both suites through Jest.

## Why

Every feature branch paid `build:debug`, full Jest, Playwright smoke and E2E smoke even when it changed only Markdown, specs or ADRs — the most common harness and documentation change. The local runner model has no CI to absorb that cost (ADR 0022, ADR 0019), so cheap documentation work was gated like application code. A strict all-files-are-documentation rule cannot downgrade a code change: one non-documentation path restores the full always levels.

## Consequences

- Documentation-only branches gate in the time of the doc lints plus the harness Jest suite instead of the full build, Playwright and E2E stack.
- Two branches that both touch only documentation still gate with the same doc lints; the full gate on `develop` never runs automatically, so a documentation tier regime checks less than the full gate by design (it runs no build and no browser suite).
- `npm run test:harness` (`jest harness/tests`) is the harness suite level used by the documentation tier.

## Alternatives rejected

- A skip-gate flag: agents would use it; the tier is derived from the changed paths instead (ADR 0019).
- Adding CI runners to absorb the gate cost: the factory stays local by owner decision (ADR 0019, ADR 0022).
- A Markdown-extension-only rule: spec acceptance artifacts (HTML mockups, JSON manifests, screenshots) and the ADR catalog are documentation too.
