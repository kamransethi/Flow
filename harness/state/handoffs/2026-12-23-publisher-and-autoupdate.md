# 2026-12-23 - publisher kamransethi and auto-update flag

Updated publisher/repository identity from `flux-software` to `kamransethi` (`kamransethi.flow`, `https://github.com/kamransethi/Flow`, docs `https://kamransethi.github.io/Flow`) across package metadata, update checker/installer, URLs, docs, install scripts, ADR 0033, workflow guidance and tests. Verified both credentials against publisher `kamransethi` with `vsce verify-pat` / `ovsx verify-pat` (both exit 0; keys `VSCODE_MARKETPLACE_PAT` and `OPEN_VSX_PAT`).

Also hid/disabled the built-in GitHub auto-updater behind the off-by-default `flow.autoUpdate.enabled` feature flag because VS Code Marketplace and Open VSX handle extension updates: default false, both update settings hidden from the Settings panel registry/More settings, `flow.update.check` command palette entry gated by the flag, `UpdateChecker.check()` returns idle without network calls when disabled, and docs/CHANGELOG updated. Added tests; targeted Jest 214 passed; docs build passed; acceptance evidence for spec 208 refreshed.

Next: commit, push develop, then run `npm run release` for v2026.12.2301 (`kamransethi.flow`) after owner's "try again" instruction.
