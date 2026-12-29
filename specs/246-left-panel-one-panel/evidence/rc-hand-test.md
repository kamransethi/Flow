# RC hand-test evidence: Left Panel (spec 246)

**Status: NOT RUN — prepared 2026-12-29.** Run this on the rebuilt RC VSIX
that contains spec 246, following `harness/docs/WORKFLOW.md`
"RC hand-test checklist". The earlier RC smoke never exercised the panel:
`flow.home.enabled` defaults to `false`, the panel is hidden from Flow's own
Settings UI and the Command Palette while off, and the hand-test pack
omitted the flag flip. Do not mark any box from an F5/dev window or a daily
profile; the clean-profile run below is the evidence. The shipped default
stays `false` — changing it is a separate owner decision, and nothing here
authorizes a publish.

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
| User `settings.json` evidence filed at | |
| Defects / residuals | |

## Checklist

- [ ] Fresh clean profile (new `--user-data-dir` and `--extensions-dir`);
      RC VSIX installed into that profile, same directories used to launch.
- [ ] Default-off proven before any setting change: no Flow Home panel in
      the Activity Bar, no Flow Home commands in the Command Palette.
- [ ] Flag enabled exactly as documented: **Ctrl+,** (Cmd+, on macOS),
      **User** tab, search `flow.home.enabled`, tick on (or
      `"flow.home.enabled": true` in the User `settings.json`); window
      reloaded once if the Activity Bar icon was missing.
- [ ] One-column build check passes: one scrolling column, no
      Note / Workspace / Skills / Setup tabs; section order header, Share,
      Needs attention, Get started (first run), Continue, This note,
      Create, Workspace health (collapsed); empty sections hidden.
      Four tabs = stale build: stop, record the version, reinstall.
- [ ] Open-note checks pass: This note and Continue populate, Create offers
      New note and From template, Workspace health expands, Skills Library
      opens from the header overflow menu, badge is interrupt-only.
- [ ] A note opens in the Flow editor and an edit saves, in the same
      clean-profile session.
- [ ] Flag turned back off in User settings: panel and palette commands
      disappear, Skills Library still works; final flag state recorded.
- [ ] Screenshot of the one-column panel and the User settings line filed
      with this record; throwaway profile deleted afterwards.
