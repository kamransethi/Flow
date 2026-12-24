# 2026-12-22 — review-comments (spec 203)

Implemented spec 203: shared Obsidian review-comment grammar/masking/prompt module, TipTap inline/block nodes with source-exact serialization, masking across indexer/linter/headings/search/chunks/exports/outline, `flow.review.commentAuthor` setting with Use Git name, six editor commands/composer, Review tab in the Inspector, read-only `flow_list_review_comments` LM tool and `flow comments` CLI, generated agent skill entry.

- Tasks T001–T029 checked; independent review in `specs/203-review-comments/review.md` (all critical/high fixed and re-reviewed).
- Focused Jest, full lint, visual suite, matched E2E (`31-save-fidelity.spec.ts`) and Playwright review-comments browser suite pass; gate stamps HEAD.
- Generated outputs updated only through generators (`generate:settings-schema`, `generate:lm-tools`, `generate:skills`, `generate:command-palette`).
