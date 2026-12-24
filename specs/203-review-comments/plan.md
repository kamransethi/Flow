# Implementation Plan: review-comments

**Spec**: [spec.md](spec.md)
**Created**: 2026-12-22

## Approach

One shared, pure parser defines the syntax; every consumer either renders
it (two TipTap nodes modeled on `htmlComment.ts`) or blanks it (the
existing masked-scan seams). No new persisted state anywhere: comments are
parsed from file bytes at call time, the editor keeps raw text on the
nodes, and resolve is a node deletion. The agent surfaces are one read-only
query (`src/core/graph/queries/reviewComments.ts`) exposed twice: the LM <!-- lint-docs-ignore -->
tool catalog entry (regenerated contributions) and the CLI `comments`
command. The handoff prompt is a fixed constant built by a pure function.

Existing pieces reused unchanged in behavior: `htmlComment.ts` (node
pattern), `htmlComment.insert` (insertion command pattern),
`DialogSystem` form (composer), `registerInspectorTab` (the Review tab),
`maskedLines`/`maskMarkdownCode` (masking seam), `resolveDoc` (tool and
CLI note resolution), `flowToolFixture` (tool tests), the CLI command
table, `clipboardUtils.copyToClipboard`, `captureProcess` for the git
name lookup, and the settings bridge's automatic forwarding of new
settings-registry messages.

Read [assessment.md](assessment.md) before writing code: it holds the
normative grammar, the placement and refusal matrix, the tool/CLI output
shape, the verbatim prompt, the edge-case matrix and the surfaces
inventory. This plan does not repeat them.

## Architecture and contracts

- **Grammar and classification** live only in
  `src/shared/reviewComments.ts` (pure, no vscode). <!-- lint-docs-ignore --> The webview nodes,
  the graph masker, the linter, the search bodies, the query and the CLI
  all call it. A parity test proves the webview document and the raw-text
  parser agree on the comment set for fixture documents.
- **Nodes**: `ObsidianCommentInline` (group `inline`, content `text*`,
  `marks: ""`, `code: true`) and `ObsidianCommentBlock` (group `block`)
  in `src/webview/extensions/obsidianComment.ts`. <!-- lint-docs-ignore --> Tokenizers claim the
  syntax outside code (an inline marked tokenizer, and a block tokenizer
  for whole-line and `%%`-delimited block forms, following the container
  tokenizer pattern in `panelsTableWrapper.ts`). `renderMarkdown` emits
  the stored raw text verbatim. The plugin mirrors `htmlComment.ts`'s
  `TipTapPlugin` export for `editorExtensions.ts` segment wiring.
- **Masking**: `src/shared/markdownCode.ts` gains an `obsidianComments`
  mask option (same-length blanking after code blanking). The three
  indexer call sites pass it; the linter blanks comment ranges before its
  rules run; search bodies and semantic chunks are masked. Heading text
  (`shared/headingUtils.ts`, `core/graph/graphHeadings.ts`) and the
  webview outline/TOC labels exclude comment content.
- **Messages**: one new webview-to-host type, `SETTINGS_USE_GIT_NAME`
  (payload `{ key: string }`), handled inside the settings handler
  registry so `settingsBridgeHandler` forwards it automatically. The
  settings payload gains `reviewCommentAuthor: string`. The Review tab
  and the commands need no host messages: the tab reads the live
  ProseMirror document, the copy prompt uses the webview clipboard
  helper. Every contract lands in `src/shared/messageTypes.ts` with its
  handler (lint:message-contracts).
- **Settings**: registry key `review.commentAuthor`, config field
  `reviewCommentAuthor`, default `""`. The Editor page renders a text row
  plus a `type: "action"` row (`actionLabel: "Use Git name"`,
  `actionType: SETTINGS_USE_GIT_NAME`). The handler resolves the
  workspace folder, runs `git config user.name` through `captureProcess`
  in `src/services/uvRuntime.ts` (exit 1 means unset, not an error), and
  writes a non-empty result through the existing settings update path so
  the live re-send refreshes the UI. Failure or unset shows a notice and
  changes nothing.
- **Tool**: `flow_list_review_comments` in `src/shared/toolCatalog.ts`
  (read-only, `doc` required, `workspace` optional; reference name
  `flow-list-review-comments`). The handler in
  `src/features/llm/languageModelTools.ts` loads the graph snapshot,
  resolves the doc with `resolveDoc` semantics, then reads the file and
  parses it fresh through the shared query. Output shape and the
  found/ambiguous contracts are in [assessment.md](assessment.md).
- **CLI**: `comments` joins `COMMAND_FLAGS`
  (`{ values: ["limit", "offset"], booleans: [] }`), `HELP` and
  `COMMAND_HELP`; `program.ts` calls the same query. Read commands print
  JSON; a missing note prints `found: false` with exit 0.
- **Prompt**: `buildReviewHandoffPrompt(vaultRelativePath)` in
  `src/shared/reviewComments.ts` returns the fixed text; <!-- lint-docs-ignore --> nothing else
  constructs it.
- **State**: none. No DB table, no graph.json schema change, no
  sidecar, no cache. The file is the storage.

## Files and layers

<!-- lint-docs-ignore-start -->

| Area | Change | Test layer |
| --- | --- | --- |
| `src/shared/reviewComments.ts` (new) | Grammar, classification, masker, formatter, prompt builder | Jest unit, no mocks |
| `src/shared/markdownCode.ts` | `obsidianComments` mask option | Jest unit |
| `src/webview/extensions/obsidianComment.ts` + `.css` (new) | Nodes, tokenizers, raw serialization, marker styling | Jest round-trip suites; visual |
| `src/webview/core/editorExtensions.ts` | Wire the new plugin segment | Covered by round-trip tests |
| `src/core/graph/indexer.ts` | Pass the mask option at the three scan sites | Jest integration |
| `src/shared/headingUtils.ts`, `src/core/graph/graphHeadings.ts` | Heading text excludes comments | Jest unit |
| `src/services/markdownSyntax/markdownLinter.ts` | Blank comments before rules | Jest unit |
| `src/core/graph/searchIndex.ts`, `semanticChunker.ts` (verify call sites) | Bodies/chunks masked | Jest unit |
| `src/features/documentExport.ts`, `src/webview/utils/exportContent.ts` | Comment nodes excluded from exports | Jest export suites |
| `src/webview/features/presentation.css` | Hide markers in presentation mode | Visual/Playwright |
| `src/features/wordCount.ts` | Exclude comment text | Jest unit |
| `src/shared/editorCommandMeta.ts`, `src/webview/core/editorCommands.ts` | Five commands plus `copyPrompt` | Jest command suites |
| `src/webview/core/inspectorTabs.ts`, `src/webview/features/reviewTab.ts` (new) | Review tab | Jest unit; Playwright |
| `src/config/extensionConfig.ts`, `src/config/settingsRegistry.ts`, `src/webview/settings/pages/editorPage.ts` | Author setting and action row | Jest; schema parity lint |
| `src/shared/messageTypes.ts`, `src/shared/payloads/settingsPayloads.ts`, `src/editor/SettingsPanel.ts`, `src/editor/webviewSettingsSync.ts` | Message, payload field, handler, sync | Jest unit with injected process |
| `src/shared/toolCatalog.ts`, `src/features/llm/languageModelTools.ts` | Tool entry and handler | Jest over `flowToolFixture`; parity tests |
| `src/core/graph/queries/reviewComments.ts` (new) | One query for both surfaces | Jest unit |
| `src/cli/program.ts`, `src/cli/help.ts`, `src/cli/parseArgs.ts` | `comments` command | Existing CLI suite |
| `src/services/markdownSyntax/syntaxRegistry.ts` | Syntax entry for the generated skill | Generator check lints |
| `src/webview/features/index.ts` or feature registry wiring | Register the tab feature | Covered by tab tests |

<!-- lint-docs-ignore-end -->

## Risks and out of scope

- **Save fidelity is the top risk** (ADR 0005): comments in table cells,
  headings and list items must round-trip byte-identical while untouched,
  and an edited neighboring block must not rewrite or drop them. The
  round-trip suite is the gate; the pipe-in-table-cell case is refused by
  the composer rather than escaped.
- **Obsidian divergence**: Flow parses only the two delimited forms in the
  grammar; unclosed or free-form `%%` stays visible text. Deliberate and
  documented in the skill; no guessing, no hiding what cannot be delimited
  exactly.
- **Existing documents**: paired `%%` outside code becomes hidden in Flow
  where it was visible text before. The only known prose usage in this
  repo is the OFK `%% ofk 1` marker, which is inside fences and exempt;
  re-verify with a workspace grep before merging.
- **Settings overlay refresh** after the git-name action must go through
  the existing live re-send path, or the field will look stale; unit test
  the handler end of the path.
- **Token budget of the tool**: `context` is truncated per the shape in
  [assessment.md](assessment.md); the tool reads one file per call, never
  the vault.
- Out of scope is listed in [spec.md](spec.md).

## Harness obligations for the implementer

- Branch from `develop` with `npm run feature:start -- review-comments`;
  finish with `npm run feature:finish` and leave the worktree. Never
  `--no-verify`.
- Generated files change only through their generators:
  `npm run generate:lm-tools`, `npm run generate:skills`,
  `npm run generate:settings-schema`. Never hand-edit the generated
  contributions, schema blocks or skill blocks.
- This change touches `src/shared/` and `src/shared/messageTypes.ts`:
  run the mandatory `flow-review` after focused checks and before the
  gate and finish.
- The gate must be green and stamped on the committed HEAD; webview
  changes pull in the visual level; run the matched e2e for the editor
  surface. The mockup line is `(manual)` per the spec Clarifications, so
  no frame manifest is required; follow the described behavior and ask
  before diverging.
- Follow `harness/docs/RECIPES.md` for each seam touched: the editor
  command recipe, the TipTap node recipe, the LM tool recipe, the setting
  recipe, the accessibility checklist and the Windows checklist.
- Record one harness-feedback row before the final commit, and update
  `harness/state/STATE.md` when the session ends.
