# 2026-12-26 — Docs hero alive lines (spec 224)

- Implemented approved subtle alive lines in `docs/site/.vitepress/theme/FlowHome.vue`: 8 curved SVG paths top/right, 4 pulse paths, 38s drift, 0.06 wash, diagonal mask, mobile ≤680px adaptations (0.62 opacity, 1px stroke, `.line-extra` hidden, 0.04 wash) and reduced-motion static rules.
- Fixed snippet reduced-motion specificity so `.fx svg.fx-lines` and `.fx-lines path.pulse` get `animation: none`; verified via real docs build/preview with browser measurements at 1440/768/390 and reduced motion.
- Fresh showcase screenshots and acceptance evidence under `specs/224-docs-hero-alive-lines/acceptance/docs-hero-alive-lines/`; prototype renders/CSS copied to `specs/224-docs-hero-alive-lines/prototype/`; details in `specs/224-docs-hero-alive-lines/verification.md`.
- Zero JS/dependency changes; hero-only, no CTA echo. Synthetic local performance: CLS 0 both, LCP hero image 312ms with lines vs 320ms baseline (limit: localhost single-machine, not field data).
- Next: run the full tier gate (`.vue` change is code-tier in `validation.json`), finish via feature:finish with `--spec specs/224-docs-hero-alive-lines`, then deploy docs via established `release-docs.yml` dispatch or `npm run docs:deploy` and verify live fx-lines.
