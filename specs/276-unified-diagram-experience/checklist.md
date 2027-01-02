# Requirements checklist: unified-diagram-experience

- [x] Every requirement has a numbered FR id and an AC that a check verifies.
- [x] Plan names the test layer and the files or areas touched.
- [x] Tasks cover every FR (and AC) and are checked before Status: Implemented.
- [x] Mockups, research notes and evaluation reports are tracked under this spec folder, or explicitly waived with a rationale in the spec.
- [x] Linked checks/tests pass and `npm run gate` is green; `lint:diagram-registry` is part of `lint:all`, which `gate` always runs.
- [x] Registry schema v2 covers every diagram/drawing type including `.openflow.json` and draw.io (`.drawio.svg` only).
- [x] Adding a CLI format needs one registry row; adding a bundled format needs one row plus one adapter.
- [x] Card cues show type, inline vs external filename and legacy canvas state.
- [x] Double-click routing follows `interaction` (`canvas`, `text`, `modeler`, `external`) for every registry row.
- [x] Canvas types are external-only with a shared top bar Save; draw.io opens the external extension and never mounts a Flow canvas.
- [x] Text diagrams open one workbench with in-tab source editing, explicit Save/Apply and Open source in VS Code; inline Apply preserves the opener/alias and writes only the body.
- [x] Legacy view types (`flow.cliDiagram`, `flow.ofk`) stay registered as aliases so restored tabs keep working.
- [x] Accessibility: keyboard navigation, focus, Escape close guard and `aria-live` announcements are covered by tests.
- [x] Existing notes, files and inline samples keep working.
