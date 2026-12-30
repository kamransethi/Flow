# Branch notes — ofk-apply-to-note-fix

- Base `origin/develop` `9bc9b1d`; spec `specs/258-ofk-apply-to-note-fix/`.
- Fixed `/canvas` slash canvas Apply to note: linked-canvas session + write-back to the originating `.openflow.json` file, canvas opens beside note, debounce flush (`pagehide`) before apply, workbench save clears dirty state; top bar Apply uses shared Flow primary-action style/font/Phosphor check icon + initial theme attr.
- Focused evidence: Jest 4 suites / 41 tests passed; real VS Code E2E `openflow-canvas.spec.ts` 3 passed; `lint:all` passed; 6 screenshots viewed under `specs/258-ofk-apply-to-note-fix/evidence/`.
- Do not merge to `develop` or publish from this lane; stop ready for the finish token. Gate on macOS needs `TMPDIR=/private/tmp` for pre-existing sheet temp-dir symlink tests (unrelated to this branch).
