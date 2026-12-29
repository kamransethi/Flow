# Handoff: spec 253 mmd-file-viewer (2026-12-29)

Branch `mmd-file-viewer` ready for serial finish. `.mmd` opens preview-first
in `flow.cliDiagram` like `.d2` (Edit source toggle preserved); Mermaid renders
in-webview from bundled `mermaid.min.js`, no `mmdc`. Visual Electron proof
viewed on Mac + APPSERV under `specs/253-mmd-file-viewer/evidence/`.
Focused Jest/Playwright green; full gate blocked only by pre-existing
develop-red items from the Refresh rename (spec 221 acceptance stale,
graph-polish smoke Replay entrance) owned by graph-refresh/ofk lanes, plus
Mac-only sheet mtime Jest failures also present on clean develop.
Finish: merge fresh `origin/develop` once those lanes land, rerun full gate,
`feature:finish --spec specs/253-mmd-file-viewer`, set spec Implemented +
T006 checked. Launch held; nothing published.
