# RC hand-test evidence: Left Panel (spec 246)

**Status: NOT RUN — prepared 2026-12-29.** Run this on the rebuilt RC VSIX
that contains spec 246 with the flag dropped, following
`harness/docs/WORKFLOW.md` "RC hand-test checklist". History: the earlier RC
smoke never exercised the panel because it sat behind the off-by-default
`flow.home.enabled` flag and the hand-test pack omitted the flip; the owner
then dropped the flag properly (panel always available, setting
deprecated/ignored, Beta labelling removed). This record therefore proves
visibility by default, including with a legacy `false` in settings. Do not
mark any box from an F5/dev window or a daily profile; the clean-profile
run below is the evidence. Nothing here authorizes a publish.

## Record

| Field | Value |
| ----- | ----- |
| Date / tester / machine | |
| VSIX file, version and SHA-256 | |
| Git SHA the VSIX was built from | |
| VS Code version and OS | |
| Profile | clean (`--user-data-dir` + `--extensions-dir`) |
| Sample workspace used | |
| Screenshot filed at | |
| Defects / residuals | |

## Checklist

- [ ] Fresh clean profile (new `--user-data-dir` and `--extensions-dir`);
      RC VSIX installed into that profile, same directories used to launch.
- [ ] Panel visible by default before any setting change: Flow icon in the
      Activity Bar, panel opens, Flow Home commands in the Command Palette,
      no Beta labelling anywhere on the panel or in Settings.
- [ ] One-column build check passes: one scrolling column, no
      Note / Workspace / Skills / Setup tabs; section order header, Share,
      Needs attention, Get started (first run), Continue, This note,
      Create, Workspace health (collapsed); empty sections hidden.
      Four tabs = stale build: stop, record the version, reinstall.
- [ ] Open-note checks pass: This note and Continue populate, Create offers
      New note and From template, Workspace health expands, Skills Library
      opens from the header overflow menu, badge is interrupt-only.
- [ ] Legacy-setting check passes: `"flow.home.enabled": false` added to
      the User `settings.json`, window reloaded, panel and palette commands
      still present and the setting shows as deprecated; line removed after.
- [ ] A note opens in the Flow editor and an edit saves, in the same
      clean-profile session.
- [ ] Screenshot of the one-column panel filed with this record; throwaway
      profile deleted afterwards.
