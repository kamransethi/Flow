# Tracker and wiki brand names removed from tests and fixtures (spec 220)

Removed tracked-source occurrences of the two former external tracker/wiki product names from `src/__tests__/` (sample skill names, frontmatter keys, filter fences, issue links, comments, stress-test Markdown/DOCX fixture).

- Case-insensitive search over tracked files is clean except the pinned third-party embedding model vocabulary token, whose SHA-256 is tied to upstream download/copy verification and was intentionally left untouched.
- Spec, plan, tasks and checklist live in `specs/220-remove-tracker-wiki-names/`; cost recorded in its `cost.md`.
- Focused Jest suites passed; `npm run gate` green on `09e9b9b`; merged into `develop` (`4d83a4b`) + cost commit `de55ba3`; pushed to origin; `remove-atlassian-names` worktree cleaned.
