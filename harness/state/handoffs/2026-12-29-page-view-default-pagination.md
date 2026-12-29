# 2026-12-29 - Page view default-on + automatic pagination (spec 245 amendment)

Kamran Mac hand-test escape: page view disabled / no pagination on README.
Root cause: spec 245 shipped opt-in (`page-view: true`) and authored-divider-only;
README has neither frontmatter nor `---`, so it opened continuous and even
toggling on gave one page.

Fix (branch `page-view-default-pagination`):
- Default ON for every document incl. no frontmatter; only explicit
  `page-view: false` opts out. Opening never writes the key.
- Toggle off writes `page-view: false`; toggle on removes the key (bytes restored).
- Automatic pagination by estimated block height (52 line-unit budget,
  heading-orphan avoidance); authored dividers still force breaks.
- Export follows the same default-on switch; automatic pages reflow in export.
- Docs (writing + git-and-export), CHANGELOG, spec 245 amendment and
  escaped-defects log updated. Launch held, no publish.

Evidence: filled in at finish (focused tests, full gate, Electron screenshots).
