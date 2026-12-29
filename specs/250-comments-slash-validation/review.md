# Review — spec 250 comments + slash contract + validation loop

## Reviewed scope

- Base SHA: `42740e0`; reviewed branch commits: `7482df2` (comments author/visual/slash dispatcher + tests + evidence) and `950c7f3` (validation-loop harness rules, escaped-defect log, docs). Exact reviewed diff: `git diff 42740e0..950c7f3` plus the spec 250 metadata, CHANGELOG correction and review follow-ups landed in the final docs commit.
- Reviewer: fresh bounded `flow-review` subagent session `ses_d3d4c1b25ffeEd1bkKT4TO34bM` (read-only; no edits, no child agents, no full gate).
- Files inspected: `src/webview/core/{blockMenu,editorCommands,builtinCommands}.ts`, `src/webview/extensions/{CommandRegistry,obsidianComment}.ts` and CSS, `src/shared/{editorCommandMeta,reviewCommentCommandMeta}.ts`, `src/config/settingsRegistry.ts`, `src/webview/settings/pages/editorPage.ts`, `package.json`, `src/__tests__/core/*`, `src/__tests__/extensions/commandRegistrySlash.test.ts`, `src/__tests__/webview/features/reviewComments.test.ts`, `src/__tests__/playwright/review-comments.spec.ts` + harness, `harness/checks/lint-specs.js`, `harness/lib/specs.js`, `harness/state/escaped-defects.json`, `harness/tests/{lintSpecs,harnessHygiene}.test.ts`, `harness/docs/{ACCEPTANCE,TESTING,WORKFLOW}.md`, `AGENTS.md`, `docs/adr/0013-editor-commands-and-chrome.md`, `docs/site/02.writing/01.writing.md`, `docs/site/07.reference/01.settings-and-privacy.md`, `CHANGELOG.md`, `specs/250-comments-slash-validation/*`.

## Findings

No critical or high findings. Implementation matches the briefs' core requirements.

- **medium** — `harness/checks/lint-specs.js`: visual evidence/distinct-from were required for every user-facing spec, leaving no exemption for non-UI CLI/docs user surfaces. **Resolved:** added the explicit `**Visual evidence**: none (no UI, why)` exemption, documented it in `WORKFLOW.md`, `ACCEPTANCE.md` and `AGENTS.md`, and covered it with a fixture test.
- **medium** — `harness/checks/lint-specs.js`: a new spec with a missing/malformed `**Created**` line skipped all new rules, and spec 250 was not checked by the rules it dogfoods. **Resolved:** `**Created**: YYYY-MM-DD` is now required for every spec (all existing specs already carry it); added a missing-Created fixture test and a harness-hygiene assertion that spec 250 carries `Surfaces`, Journey AC, `Default state`, `Visual evidence`, `Distinct from` and both screenshot paths.
- **low** — `harness/checks/lint-specs.js`: visual evidence only checked existence, so an untracked image could pass. **Resolved:** added `isTrackedFile()` (`isFile` plus `git ls-files --error-unmatch` when the root is a repo; fixture roots without `.git` stay testable).
- **low** — `harness/tests/harnessHygiene.test.ts`: exact classification-set equality blocked future valid escapes. **Resolved:** asserts the three seeded classifications are present with `arrayContaining`.
- **low** — `harness/checks/lint-specs.js`: escaped-defect paths accepted directories, and a missing log was only caught by harness hygiene. **Resolved:** both checks use `isTrackedFile()`; a missing log is a `lint:specs` problem when the root has `.git`.
- **low** — copy typos: `docs/site/02.writing/01.writing.md` "initial chip" → "initials chip", `specs/250-comments-slash-validation/spec.md` "asks for it nobody again" → "never asks for it again"; CHANGELOG entries moved out of the released 2026.12.2701 section into Unreleased Fixed and "3%" corrected to "3px". **Resolved in the final docs commit.**
- **low (completion state)** — uncommitted docs, unchecked tasks, missing handoff. **Resolved in the final docs commit** (spec Implemented, tasks/checklist checked, handoff written, CHANGELOG amended).

## Review follow-up tests and residuals

- Post-review harness tests: `npx jest harness/tests/lintSpecs.test.ts harness/tests/harnessHygiene.test.ts harness/tests/specNew.test.ts` — 3 suites / 45 tests passed; `npm run lint:specs` whole tree passed after staging the new tracked paths.
- Pre-review focused evidence: Jest 10 suites / 128 tests passed; Playwright `review-comments.spec.ts` 5 passed (with evidence capture); whole-tree `lint:all`, `lint:specs`, `lint:acceptance`, Playwright smoke (207 passed, 1 skipped) and `test:visual` passed; full `npm run gate` run on the final commit.
- Residual risks (documented, non-blocking): undo after `/comme` is two steps (insert, then slash restore) and is specified/asserted indirectly by separate transactions rather than a UI undo test; dark-theme distinctness rests on the viewed evidence screenshot while computed-style assertions run in light; `DEFAULT_OFF_RE` is phrase-based; the static slash guard pins the current three `slashRange: "self"` ids, so a future legitimate self command updates that test deliberately.

## Monitor visual verification (Pepper, 2026-12-29)

- APPSERV harness evidence viewed personally: block option A (warm
  highlight wash, dashed amber border, initials chip) distinct from
  NOTE/WARNING in light and dark. First capture failed Kamran option C
  (inline pill showed author only); delta commit ac94dc4 renders
  author + text with truncation; recaptured evidence viewed and passes.
- Real VS Code visual test on Kamran MacBook Pro (approved 11:26 EST):
  worktree at ac94dc4, Extension Development Host, fixture with NOTE +
  WARNING alerts, inline pill and block comment, flow.theme light and
  dark (VS Code theme alone does not change Flow content theme; first
  dark capture caught that and was rerun with flow.theme=dark).
  2 Playwright Electron tests passed; screenshots
  evidence/comments250-mac-vscode-{light,dark}.png viewed personally:
  comments distinct from alerts by form in both themes, inline pill
  shows author + text. Temporary fixture/spec removed afterwards;
  Mac worktree left clean at ac94dc4 for hand-test.


## Serial finish integration (2026-12-29)

- Integrated fresh `origin/develop` `e4758c0` (OFK spec 251 landed) into
  `comments-slash-author-ux` (merge `1991b4c`). Conflicts: `CHANGELOG.md`
  (union), evening-mode/usability acceptance evidence + diagram-viewer
  screenshot (took develop, then re-verified both checklists with
  `acceptance:verify`, commit `0f3cc92`).
- Slash catalogue re-derived from the live registry: **36 slash commands**
  including `ofk.canvas`, `d2.insert`, `dot.insert`, `drawio.insert`;
  registry contract test passes confirm + cancel, trigger gone, following
  block kept. `ofk.canvas` needs no `slashRange: "self"` (no validation or
  anchor capture); consumption moved into `runEditorCommand` (commit
  `c940962`) so direct callers (spec 251 diagram-insert tests) get the
  same contract as the slash dispatcher, with no double-delete.
- Escaped-defect log: Left Panel flag and graph-labels entries moved from
  test-pending to covered, linked to their landed regression tests
  (commit `e828149`).
- Full gate on the merged tree under Xvfb: **passed** — build:debug,
  lint:all, Jest 895 suites / 9,778 tests passed (36 skipped, 3 todo),
  Playwright smoke 214 passed, E2E smoke 14 passed, visual 6 passed,
  HEAD stamped. (First run without a display failed only E2E launch:
  missing X server.)
