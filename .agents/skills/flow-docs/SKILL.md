---
name: flow-docs
description: Refresh Flow's docs site and screenshots after features ship. Use when the user asks to update docs or refresh the site.
---

# flow-docs

Keep the docs site and screenshots in step with `develop`.

## Phase 0 - measure

1. Run `node harness/bin/docs-delta.js --since <sha>` to see what changed
   since a commit: new commands/tools/settings the docs miss, changed pages
   and capture groups, and CHANGELOG state.
2. Read the report and list the pages and screenshots that need work.

## Phase 1 - plan and get approval

Present the short list of changes (pages to edit, capture groups to re-shoot)
and wait for the user's approval before editing.

## Phase 2 - update

- Edit `docs/site/` pages for the changed features; keep `npm run lint:docs`
  green.
- Refresh screenshots with `scripts/docs-screenshots/` (see its README).
- Draft `CHANGELOG.md` `[Unreleased]` when specs landed without notes.

## Phase 3 - verify

Run `npm run docs:build`, `npm run lint:docs`, then note the docs refresh
commit in your handoff for the next delta.
