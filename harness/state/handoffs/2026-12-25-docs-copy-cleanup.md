# Docs site copy cleaned up with stop-slop (spec 219)

Installed Hardik Pandya's `stop-slop` skill globally at `C:\Users\DK\.config\opencode\skills\stop-slop` (SKILL.md plus phrases, structures and examples references) and applied it to the docs site copy.

- Rewrote landing page copy (`docs/site/.vitepress/theme/FlowHome.vue`), docs home (`DocsHome.vue`), install note (`InstallCommand.vue`), footer/title (`config.mts`, `docs/site/index.md`) and the guide/reference Markdown pages under `docs/site/`: removed binary contrasts such as "Your files belong to you, not to an app." and "One editor for the whole document, not just the text.", em dashes, catchy fragments, repeated "real/every" emphasis and filler phrasing.
- Feature facts, commands, settings, routes and page structure are unchanged.
- Spec, plan, tasks, checklist and cost row: `specs/219-docs-copy-cleanup/`. Full `npm run gate` green on `4b5a72c`; merged fast-forward into local `develop`, cost `2d4dc05`. `docs:build`, `lint:docs`, `lint:specs` passed.
- No deploy: `git push origin develop` still fails HTTP 401 and GitHub Pages is not set up. Local preview on port 4319 serves the rebuilt main checkout.
- Pre-existing untracked `docs/analysis/` left untouched. Worktree `docs-copy-cleanup` stays registered until its cwd lock releases; run `node harness/bin/clean-worktrees.js --apply` from `develop`.
