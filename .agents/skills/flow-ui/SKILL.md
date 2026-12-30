# flow-ui

UI checklist for Flow webview work.

- Use shared components from `src/webview/components/` and the DOM helpers in `src/webview/core/`.
- Style only with design tokens from `src/webview/shared/`; follow `harness/docs/DESIGN.md` § 7.
- Use the danger style, red text and red icon on the shared danger surface, for every destructive action.
- Use the shared primary button (blue, white semibold text, shared icon) for primary actions; don't add a per-surface primary style.
- Dialogs go through `DialogSystem.openForm` or `DialogSystem.confirm`.
- Place the primary action last on the right.
- After UI changes, run `npm run lint:css` and the relevant visual tests.
- Before promising or building a mockup HTML, run `npm run mockup:new -- <name> --html <path>`: it creates the spec, frame manifest and checklist with one row + required items per frame/menu in the spec's `acceptance/` folder.
- Fill each `### <frame>` required item with concrete visible elements before editing; mark a row complete only after its check passes, all items are checked, the spec is non-Draft and `npm run acceptance:verify -- <file>` records screenshot + surface hashes; run `npm run lint:acceptance`. See `harness/docs/ACCEPTANCE.md`.
