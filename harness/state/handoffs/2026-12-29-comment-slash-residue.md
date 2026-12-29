# Comment slash residue fix (2026-12-29)

- Mac hand-test escape on RC 2026.12.2902 (@7d87300): /ad typed at the
  start of a Sample paragraph left residue, no menu; Kam: Sample comment
  added another way. Reproduced in clean-profile Electron on the Mac
  (para-start and mid-paragraph-after-space variants: NO MENU, /ad in
  file) and in the Playwright harness (new regression fails pre-fix).
- Root cause: CommandRegistry suggestion allow() charAfter guard
  rejected the trigger when a word character followed the caret.
  Spec 250 slash consumption/author dialog were not at fault: empty-
  paragraph, click, fast-type, cancel and saved-author journeys all
  consumed the trigger and prefilled/saved the author correctly.
- Fix: remove the charAfter veto. Mid-word slashes (and/or, 1/2, URLs)
  stay literal via the suggestion prefix rule (block start or after a
  space) and the invalid-char query check; code/frontmatter guards
  unchanged.
- Regression: Playwright review-comments slash /ad at paragraph start
  (and mid-paragraph) -> Add review comment Kam/Sample, no /ad in
  markdown, paragraph intact, author prefilled on second composer.
- Launch held; nothing published.
