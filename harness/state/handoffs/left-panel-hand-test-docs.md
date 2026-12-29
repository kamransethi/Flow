Docs/process only, no product code and no default change: `flow.home.enabled`
stays `false` (owner decision pending) and launch/publish remains held.
Added the RC hand-test checklist to `harness/docs/WORKFLOW.md` (exact
Ctrl+, / User-settings enable steps, one-column vs four-tabs stale-build
check, clean-profile smoke-with-flag-on procedure and evidence record), an
F5 note in `CONTRIBUTING.md`, and the prepared NOT-RUN evidence record at
`specs/246-left-panel-one-panel/evidence/rc-hand-test.md` to fill in on the
rebuilt RC. Branch `left-panel-hand-test-docs` on APPSERV, based on
`42740e0`; finish is serial-last after the toolbar, doctor and OFK lanes,
integrating fresh `origin/develop` and gating the documentation tier before
merge/push. Residual: the clean-profile flag-on smoke itself still has to
run on the rebuilt RC; this change only makes it impossible to skip silently.
