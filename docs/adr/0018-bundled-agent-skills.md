---
id: "0018"
title: "Bundled agent skills are folders under skills/, copied to dist/skills/"
status: active
date: "2026-11-07"
---

# ADR 0018 — Bundled agent skills are folders under skills/, copied to dist/skills/

## Rule

Flow writes agent skills into a repository's skill folders (`agentMarkdown.skillFolders`, default `.opencode/skills`) so the host's agent learns Flow's Markdown and editable HTML decks (ADR 0005). A bundled skill is a folder `skills/<name>/` at the repo root.

- `SKILL.md` in the Agent Skills format (frontmatter `name` = folder name, `description`, optional `metadata`), plus any extra files (`references/`, `assets/`). `{{product.name}}` and `{{product.shortName}}` render from `PRODUCT`.
- `flow-skill.json`: what the editor needs and the agent doesn't, `label` (messages), `recommendFor` (file extensions the Writing surfaces suggest it for) and `order`. It is never written to a repository.
- Text that must match the code sits between `<!-- BEGIN GENERATED <id> … -->` and `<!-- END GENERATED <id> -->`. `npm run generate:skills` rewrites those blocks from `SKILL_SECTION_GENERATORS` (`src/services/markdownSyntax/skillSections.ts`) and refreshes the repo's own `.opencode/skills/` copies. The committed file is the reviewed text; the markers are stripped at install.
- `scripts/copy-skills-to-dist.js` (part of `npm run vendor:copy`) copies `skills/` to `dist/skills/`; `skills/` is in `.vscodeignore`, and `verify-build.js` fails when a skill is missing from `dist/skills/`. At runtime `src/services/bundledSkills.ts` loads and validates the catalog; an invalid folder is skipped with a warning.
- `flow.agentMarkdown.addSkill` takes a skill name (status link, Writing view row) or offers a quick pick of every bundled skill.
- Install keeps the marking rules: frontmatter gains `generated-by: flow-editor`, `content-hash` and `extension-version`; a copy without the marker is the team's and is never overwritten. The hash covers the body and, for multi-file skills, every extra file's path and content; a single-file skill hashes exactly as before, so existing installs stay current.

## Enforcement

- `src/__tests__/services/markdownSyntax/skillSections.test.ts`: committed generated blocks equal their generators (fails with "run npm run generate:skills"); fill and strip rules.
- `src/__tests__/services/bundledSkills.test.ts`: every folder under `skills/` loads without problems and renders without markers or placeholders; validation, rendering, multi-file hashing, classification, recommendation, loading.
- `src/__tests__/services/markdownSyntax/flowMarkdownSkill.test.ts`, `flowPresentationSkill.test.ts`: each skill's content claims, and the `.opencode/skills/` repo copies are current.
- `src/__tests__/features/agentMarkdown/skillStatusBar.test.ts`: published state per file type, named and quick-pick adds, multi-file writes, missing catalog.
- `scripts/verify-build.js`: `dist/skills/<name>/SKILL.md` and `flow-skill.json` exist for every source folder.

## Why

Each skill used to be TypeScript: `flow-markdown` was built line by line from `syntaxRegistry` and `flow-presentation` was a `String.raw` template, so a new skill needed a module, a command, a `package.json` entry and new Writing copy, could only be one file, and only `flow-markdown` was ever recommended. Folders of Agent Skills documents are readable, reviewed as committed text, support extra files, and are discovered from one catalog.

## Alternatives rejected

- Keep skills in TypeScript, one module per skill: unreadable as documents, a code change per skill.
- Fill generated blocks at runtime instead of committing them: the shipped text is never reviewed; a registry change would silently change every user's skill.
- Hand-write flow-markdown fully, with a test that each registry feature is mentioned: mentions drift from the exact examples and normalisation table the linter and save path guarantee.
- Import `SKILL.md` into the bundle as text (esbuild loader): needs a generated index for discovery and can't ship extra files as a folder.
- Put Flow metadata in `SKILL.md` frontmatter: it would be written into every user's repository and read by their agent.
