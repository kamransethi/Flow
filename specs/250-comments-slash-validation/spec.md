# Feature Specification: comments-slash-validation

**Spec**: `250-comments-slash-validation`
**Mockup**: `(manual)`
**Created**: 2026-12-29
**Status**: Implemented (2026-12-29)
**Workflow**: spec-kit
**Surfaces**: `src/webview/core/editorCommands.ts`, `src/webview/core/blockMenu.ts`, `src/webview/extensions/CommandRegistry.ts`, `src/webview/extensions/obsidianComment.ts`, `src/webview/extensions/obsidianComment.css`, `src/webview/settings/pages/editorPage.ts`, `src/config/settingsRegistry.ts`, `harness/checks/lint-specs.js`, `harness/state/escaped-defects.json`
**Default state**: On by default — no feature flag; author write-back, comment highlight presentation, slash trigger consumption and the validation-loop harness rules ship enabled.
**Visual evidence**: `specs/250-comments-slash-validation/evidence/comments-vs-alerts-light.png`, `specs/250-comments-slash-validation/evidence/comments-vs-alerts-dark.png`, `specs/250-comments-slash-validation/evidence/comments250-mac-vscode-light.png`, `specs/250-comments-slash-validation/evidence/comments250-mac-vscode-dark.png`
**Distinct from**: NOTE and WARNING alerts by a dashed warm highlight card with a comment icon and initials avatar chip (alerts use a 3px hue left bar and tinted block with no author chip), and an inline highlight pill with icon + author + comment text (truncated with ellipsis, full text in the title and accessible name) and no literal `%%` decorations.

## Sections

- Understanding
- Approaches considered
- Problem
- User scenarios
- Requirements
- Clarifications
- Acceptance criteria
- Out of scope
- Testing
- Files

## Understanding

- **Goal**: fix the review-comment hand-test escapes end to end and close the validation feedback loop that let them ship: the first author entered in the composer is saved once and prefilled afterwards, review comments look like warm highlight notes rather than alerts, every slash-surface command consumes its trigger through one dispatcher-owned contract, and new user-facing specs/escaped defects are checked mechanically.
- **Scope**: author write-back via the existing settings bridge, comment visual + light/dark evidence screenshots, dispatcher-owned slash range contract with a registry-enumerated behavioural test and static guard, `lint:specs` validation-loop rules dated after 2026-12-29, escaped-defect log, finish-report rule docs, user docs, CHANGELOG and handoff.
- **Assumptions / exclusions**: neutral example content only; no merge/push/publish/version bump; existing and in-flight specs (created on or before 2026-12-29) are grandfathered; the author is saved only while the setting is empty, changing identity stays explicit in Settings.
- **Confirmed paraphrase**: the owner and implementer briefs for this lane were followed exactly; helper behaviours observed in code are reported in the final output.

## Approaches considered

- **Option A — per-command slash range deletion with a bigger allowlist.** Rejected: the allowlist is how the next command leaks; the dispatcher must own consumption and self-consuming commands must declare it.
- **Option B — save the author on every composer change.** Rejected for now: identity should not be silently overwritten when editing someone else's comment or typing a one-off author; save only when the setting is empty.
- **Option C — colour-only comment distinction.** Rejected: warning alerts are amber too; comments differ by form (dashed highlight card, icon, author initials chip, inline pill) and the evidence screenshot places them beside NOTE/WARNING alerts.
- **Chosen**: dispatcher consumption with explicit `slashRange: "self"` for the three validate/anchor commands; first-run author write-back; warm highlight form with rendered evidence; dated mechanical lint rules plus an escaped-defect log.

## Problem

Typing `/comme` and choosing Add review comment left `/commen` in the document, asked for the author again on every comment, and rendered the comment as a blue-bar alert lookalike. The slash contract existed (`args.range`) but consumption was opt-in per command through an `IGNORES_RANGE` allowlist, bypassing the real dispatcher seam was not tested, and the validation harness had no way to require a user journey, shipped default state, confusable-UI visual judgment or classify escaped hand-test defects.

## User scenarios

- As a reviewer, I type `/comme`, choose Add review comment, enter my name once, and the composer never asks for it again in this session or after restart; the slash text is gone and the comment block replaces the slash paragraph.
- As a reviewer, when I cancel the composer the slash text is still gone; when validation rejects (frontmatter/code/selection shape) my typed text stays and a status notice explains why.
- As a reader scanning a page, I distinguish warm dashed highlight comment cards with an icon/initials chip and inline highlight pills showing author + comment text from NOTE and WARNING alerts in both light and dark themes.
- As a maintainer, adding a slash command without consuming its trigger fails a registry-enumerated behavioural test, and reintroducing a contract-breaker allowlist fails a static guard.
- As a future spec author, a spec created after 2026-12-29 fails `lint:specs` without `Surfaces`, a Journey AC, visual evidence/distinct-from and default-state declarations; escaped hand-test defects are logged with a classification and a checked test or honest pending lane.

## Requirements

- **FR-001**: On a successful insert composer submit, if the saved `review.commentAuthor` setting is empty, persist the entered author globally via `UPDATE_SETTING`, update the webview's local author immediately so the next composer is prefilled, and show a status notice if `SETTINGS_UPDATE_RESULT` reports failure while still inserting the comment. Edit mode and different-author inserts never overwrite a saved identity.
- **FR-002**: Update the `review.commentAuthor` description everywhere it lives (registry, generated `package.json` schema via `generate:settings-schema`, editor Settings page) to say the composer asks once and saves the answer.
- **FR-003**: Review comments use the warm highlight design-token family and differ from alerts by form: no blue/grey fill or 3px left bar; block comments are dashed amber highlight cards with a `comment-discussion` icon, initials avatar chip, foreground author and text; inline comments are highlight pills with icon + author + comment text, author visually distinct from text (weight/colour), long text truncated with max-width and ellipsis while the full text stays in the title and accessible name, authorless comments showing their body without a fake author, and no literal `%%` decorations. Light/dark, focus-visible, hover, selected/NodeSelection, print and presentation states are handled; Review tab cards are unchanged.
- **FR-004**: Tracked acceptance screenshots show the block and inline comment beside NOTE and WARNING alerts on the same page in light and dark, with neutral example content, under `specs/250-comments-slash-validation/evidence/` and also copied to the monitor evidence folder outside the tracked spec.
- **FR-005**: `runBlockMenuCommand` owns slash range consumption by default (delete before run, pass no range); `IGNORES_RANGE` is deleted; `startCommandChain` is focus-only. Only commands declaring `slashRange: "self"` receive `args.range`, validate first, consume on success and keep text + notify on rejection: `reviewComment.insert`, `file.link`, `image.workspaceSearch`. Cancel consumes the trigger; undo restores it (one undo removes the inserted block/comment, a second restores the slash text).
- **FR-006**: A behavioural test enumerates every slash-surface command from the live registry at runtime (no hand list, so OFK additions are covered) and runs each through `runBlockMenuCommand` in a real editor with `/xyz` and a following paragraph on confirm and cancel, asserting trigger gone and no corruption; it also covers `CommandRegistry` file/image suggestion items. A static guard fails when a slash command is not dispatcher-consumed or `slashRange: "self"` with `args.range`, and when an `IGNORES_RANGE`-style allowlist returns.
- **FR-007**: Playwright `review-comments.spec.ts` exercises the real `/comme` slash path through the composer, first-run author save/prefill, cancel consumption, and computed-style distinctness from NOTE/WARNING alerts; the evidence capture test produces the light/dark screenshots.
- **FR-008**: `lint:specs` enforces for specs whose `**Created**` date is after 2026-12-29: a `**Surfaces**:` line (or `none (internal, why)` exemption), at least one Journey AC for user-facing specs, a `**Visual evidence**:` line naming an existing tracked image under `specs/`, a `Distinct from X by Y` line, and `**Default state**:`; a default-off flag also needs an `**Owner decision**:` and `**Hand-test**:` naming the `flow.*` flag. Specs dated on or before 2026-12-29 and in-flight lanes are grandfathered; tests cover both sides of the date.
- **FR-009**: Add `harness/state/escaped-defects.json` seeded with the review-comments, Left Panel flag and 221 labels escapes, each with classification (`spec-gap` / `seam-untested` / `fixture-scale` / `default-state` / `visual-judgement`), linked spec/fix lane and existing regression test paths (or honest test-pending reason); `lint:specs` checks linked paths exist.
- **FR-010**: Document the validation-loop rules, visual evidence/distinct-from, default-state and finish-report order (journey evidence + screenshot viewed + default state + residuals first) in `harness/docs/ACCEPTANCE.md`, `harness/docs/TESTING.md`, `harness/docs/WORKFLOW.md` and `AGENTS.md`; update ADR 0013 for the dispatcher-owned slash contract.
- **FR-011**: Add user docs for the review-comment author prompt, highlight appearance and slash-menu consumption/cancel behaviour, a CHANGELOG entry, and a handoff fragment under `harness/state/handoffs/`.
- **FR-012**: Regenerate only generated outputs through their generators (settings schema via `npm run generate:settings-schema`) and keep registry, `package.json` and editor page description copy in sync.

## Clarifications

- **Visual decision (Kamran, 2026-12-29 11:31 EST):** block = option A warm highlight sticky-note card (dashed amber border, comment icon, initials chip, foreground text); inline = option C highlight pill with author + comment text; option B margin bubble rejected. The default A-only note is superseded by this decision.
- None; the rest of the brief is the owner-confirmed scope.

## Acceptance criteria

- **AC-001** (Journey, FR-001, FR-002, FR-012): From an empty setting, the real slash flow opens the composer with an empty Author, entering `Dana Scully` posts `UPDATE_SETTING` for `review.commentAuthor`, the next composer is prefilled with `Dana Scully`; separate Jest tests prove edit/different-author non-overwrite and failure notice while the comment inserts; registry/`package.json`/editor page copy agrees.
- **AC-002** (Journey, FR-003, FR-004, FR-007): Rendered Playwright screenshots in light and dark show the block and inline comment beside NOTE and WARNING alerts on the same page; computed-style assertions prove no 3px left bar, dashed card, distinct backgrounds, inline comment text visible in the pill with ellipsis truncation for long text, distinct author weight/colour and no `%%` pseudo decorations; the reviewer views both images before ready-to-finish.
- **AC-003** (Journey, FR-005, FR-006, FR-007): The registry-enumerated Jest test runs every runtime slash-surface command through `runBlockMenuCommand` on confirm and cancel and a real rejection path keeps `/xyz` + notifies; file/image suggestion items are covered; static guard rejects allowlists and undeclared self commands; Playwright `/comme` replaces the slash paragraph and no `/comme` remains.
- **AC-004** (FR-008, FR-009): Harness fixture tests prove new rules apply only after 2026-12-29 (both sides of the boundary), default-off requires owner decision + flag-naming hand-test, escaped-defect classifications/paths are checked; whole-tree `npm run lint:specs` and `npm run lint:acceptance` pass.
- **AC-005** (FR-010, FR-011): `lint:docs` resolves updated ACCEPTANCE/TESTING/WORKFLOW/AGENTS/ADR/user-doc pointers; CHANGELOG and handoff exist; `review.md` records the independent flow-review; full `npm run gate` is green in this worktree.

## Out of scope

- Merging to `develop`, pushing, publishing, version bumps, reading `.env` files, editing other lanes' worktrees.
- Author write-back modes other than save-when-empty; changing the Review tab card visual; redesigning alerts.

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?` — Jest for commands/settings/authors/harness lints, real TipTap editor in jsdom for slash contract, Playwright browser harness for `/comme` and rendered visual evidence, whole-tree lint and gate.
- Proof: focused Jest 10 suites / 128 tests (`src/__tests__/core/slashCommandContract.test.ts`, `src/__tests__/core/editorCommands.test.ts`, `src/__tests__/core/blockCommands.test.ts`, `src/__tests__/core/blockMenu.test.ts`, `src/__tests__/webview/features/reviewComments.test.ts`, `src/__tests__/extensions/commandRegistrySlash.test.ts`, `src/__tests__/webview/features/reviewTab.test.ts`, `src/__tests__/editor/obsidianComment.test.ts`, `src/__tests__/editor/reviewCommentPayload.test.ts`, `src/__tests__/editor/handlers/settings/reviewCommentAuthor.test.ts`); harness Jest 3 suites / 45 tests (`harness/tests/lintSpecs.test.ts`, `harness/tests/harnessHygiene.test.ts`, `harness/tests/specNew.test.ts`); Playwright `src/__tests__/playwright/review-comments.spec.ts` 5 passed; whole-tree `npm run lint:specs` (66 specs) and `npm run lint:acceptance` (16 checklists, 63 complete); full `npm run gate` green and stamped on HEAD. Delta 2026-12-29 (inline author + text pill): Jest 3 files / 36 tests (`obsidianComment.test.ts`, `reviewComments.test.ts`, `reviewTab.test.ts`) and Playwright `review-comments.spec.ts` 5 passed with inline text/truncation computed-style assertions; evidence recaptured at 568x476.

## Files

| File | Role |
| --- | --- |
| `src/shared/editorCommandMeta.ts`, `src/shared/reviewCommentCommandMeta.ts` | `slashRange` metadata for self-consuming slash commands |
| `src/webview/core/blockMenu.ts`, `src/webview/core/editorCommands.ts`, `src/webview/core/builtinCommands.ts`, `src/webview/extensions/CommandRegistry.ts` | Dispatcher-owned consumption, author write-back, slash self consumption |
| `src/webview/extensions/obsidianComment.ts`, `src/webview/extensions/obsidianComment.css` | Highlight comment visual, icon, initials chip, inline author + text pill, truncation, no literal delimiters |
| `src/config/settingsRegistry.ts`, `src/webview/settings/pages/editorPage.ts`, `package.json` | Setting copy and generated schema |
| `harness/checks/lint-specs.js`, `harness/lib/specs.js`, `harness/state/escaped-defects.json` | Dated validation-loop rules, scaffold metadata, escaped-defect log |
| `harness/docs/ACCEPTANCE.md`, `harness/docs/TESTING.md`, `harness/docs/WORKFLOW.md`, `AGENTS.md`, `docs/adr/0013-editor-commands-and-chrome.md` | Validation-loop docs and slash contract |
| `docs/site/02.writing/01.writing.md`, `docs/site/07.reference/01.settings-and-privacy.md`, `CHANGELOG.md` | User docs and changelog |
| `specs/250-comments-slash-validation/*` | Spec, plan, tasks, checklist, review, evidence screenshots, handoff |
