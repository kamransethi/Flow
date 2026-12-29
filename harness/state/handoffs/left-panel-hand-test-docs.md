Left Panel lane (sole lane), branch `left-panel-hand-test-docs` on APPSERV,
based on `42740e0`. Docs commit `8e5e552` added the RC hand-test checklist;
owner decision 2026-12-29 then superseded docs-only: the
`flow.home.enabled` flag is dropped properly — view/palette `when` gates
removed, every code read removed (status model/bar, link-health focus,
settings-UI conditional), setting kept deprecated/ignored for
`settings.json` compatibility, Beta labelling removed, ADR 0017 / spec 246 /
docs site / CHANGELOG / walkthrough / tests updated, RC checklist and
prepared evidence rewritten to panel-visible-by-default (incl. legacy
`false` ignored). Launch held, no publish. Finish: earliest serial slot
after integrating fresh `origin/develop`, full gate, merge; APPSERV has no
GitHub credential so the push relays via a credentialed machine. Residual:
clean-profile smoke still has to run on the rebuilt RC.
