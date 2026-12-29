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

Evidence:
- Focused: pageView + pageViewExport Jest 27/27 (default-on switch, auto-pagination layout/editor, toggle byte restore, export).
- Visual Electron (clean profile, real README.md, no frontmatter/dividers): APPSERV Xvfb + MacBook both open with body.page-view-active and 11 numbered pages (Page 1..11); narrow 700px window readable with Page 1 label; scrolled break shows Page 1 end -> Page 2 Feature overview heading start; toggle off via toolbar overflow More tools -> Page view removes labels, save writes only page-view:false frontmatter; file unchanged before toggle. Screenshots viewed by Pepper (top/break/long/narrow/toggle-off, both machines).
- CSS seam fix from screenshot review: zero vertical block margins (padding spacing), no per-block/page-start shadow.
- Full gate + serial finish: see finish record (gate queued behind graph-refresh-label; first gate attempt failed only on pre-existing spec 221 acceptance staleness from the Refresh rename, fixed by that lane landing 6ac3444, then integrated).
