# OFK canvas dev-build fix (spec 252)

- Root cause of Kamran's Mac hand-test escape: RC VSIX was never installed in his real profile; he ran the dev-host build, whose build:debug silently skipped the canvas (no OFK checkout on the Mac), and slash /canvas created a 0-byte .openflow.json that fell back to the JSON editor.
- Fix: dev build fails loudly when it would omit the canvas (existing bundle or FLOW_SKIP_OFK_CANVAS=1 skips); source resolution finds main-checkout fetch + sibling checkout; creation refuses cleanly without the bundle; new canvas files are valid openflowkit.scene v1 JSON; E2E SwiftShader on Linux.
- Mac unblocked: pinned OFK fetched into the canonical clone, bundle built (445 entries); F5/reload picks it up. Clean-profile Electron slash+direct proof viewed on Mac (real canvas) and APPSERV (WebGL-off under Xvfb in driver; E2E renders via SwiftShader).
- Residuals: SHITBOX scripted proof still owed (no shell); note embed unsaved in harness run; slash-insert-focus lane also used spec number 252 and renumbers on integration; launch held, no publish.
