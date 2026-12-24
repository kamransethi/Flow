# Assessment and implementation brief: review-comments

**Spec**: [spec.md](spec.md) · [plan.md](plan.md) · [tasks.md](tasks.md)
**Date**: 2026-12-22

This is the complete brief for the implementing agent. It records what was
investigated, the normative format contract, every rule the implementation
must satisfy, and the test matrices. Read `AGENTS.md` first for the repo's
standing rules; this file does not repeat them, it adds the feature-specific
ones.

## 1. Where the request comes from

The owner pointed at the `review` feature of
`github.com/concretios/markdown-for-humans` (a VS Code Markdown editor close
to Flow in spirit). What that project ships today is a *feedback session*:
the document is frozen, a reviewer comments on rendered text, blocks,
table cells and captured screenshots, and **Finish and copy** seals a
bundle under `.md4h/feedback/<doc>/<round>/feedback.md` (frontmatter with
a source SHA-256, per-item locators, fenced instructions for an agent)
and puts a handoff prompt on the clipboard. It is a strong design for
exact-anchored, evidence-heavy review, and it deliberately does not touch
the reviewed file.

Flow's users asked for the opposite trade-off: comments **inside the
checked-in Markdown**, in the Obsidian comment syntax, so they travel with
git, survive a clone, are hidden by Obsidian's reading view, and can be
actioned by the next human or agent with nothing but the file. The owner
confirmed that direction and the six decisions in the spec's Understanding.

What Flow borrows from the md4h experience (ideas, not code): an ordered
comment rail with cards, a handoff prompt with per-item reporting, and the
no-fuzzy-matching discipline (exact evidence, exact deletion). What Flow
does not borrow: frozen sessions, sidecar bundles, source hashes, sealed
state, and any second document model.

## 2. Flow today (verified, with the seams to reuse)

- `%% ... %%` currently has no handler in Flow: marked treats it as plain
  text, so it renders literally in the editor and everywhere else.
- `src/webview/extensions/htmlComment.ts` is the node pattern to copy:
  inline and block nodes whose text content *is* the raw source
  (`<!-- ... -->`), a `markdownTokenizer` for the inline form, interception
  of the block `html` token, `marks: ""` and `code: true`, and a
  `TipTapPlugin` export wired through the extension segments in
  `src/webview/core/editorExtensions.ts`. Its CSS lives beside it
  (`htmlComment.css`) and presentation mode hides it
  (`src/webview/features/presentation.css`).
- `src/shared/markdownCode.ts` is the masking seam: `findCodeRanges`
  (fences and inline code), `maskMarkdownCode` with the `htmlComments`
  option, `maskedLines`. The graph indexer calls it at three sites
  (`src/core/graph/indexer.ts`, around lines 260, 321 and 444) with
  `{ htmlComments: true }`.
- `src/services/markdownSyntax/markdownLinter.ts` has its own line-based
  masking for inline code and HTML comments; comment content must be
  blanked there too, or lint rules will fire on hidden text.
- `src/shared/headingUtils.ts` and `src/core/graph/graphHeadings.ts`
  derive heading text from raw lines; the webview outline/TOC derive it
  from the ProseMirror document. Both must exclude comment content.
- Inspector tabs: `src/webview/core/inspectorTabs.ts`
  (`registerInspectorTab`, the `InspectorTabId` union) and the pattern in
  `src/webview/features/issuesTab.ts` (sections, badges, empty state,
  refresh).
- Commands: registry entries in `src/shared/editorCommandMeta.ts`,
  implementations in `src/webview/core/editorCommands.ts`; the
  `htmlComment.insert` entry shows the shape (group `advanced`, icon
  `comment`, catalog surfaces).
- Dialogs: `DialogSystem` form (`src/webview/core/dialogForm.ts`,
  `openDialogForm`) with `fields` of type `text`/`textarea`, required
  flags, hints and validation errors.
- Settings: `src/config/settingsRegistry.ts` plus
  `src/config/extensionConfig.ts`, the Editor page in
  `src/webview/settings/pages/editorPage.ts`, `SettingDef` with
  `type: "action"` (`actionLabel`, `actionType`), the settings message
  registry `SETTINGS_MESSAGE_HANDLERS` in `src/editor/SettingsPanel.ts`,
  and the bridge in `src/editor/handlers/settingsBridgeHandler.ts`, which
  forwards every registry type automatically. The settings schema and
  package.json contributions are generated: `npm run
  generate:settings-schema`.
- Subprocesses: `captureProcess` in `src/services/uvRuntime.ts` returns
  `{ code, output }`; `git config user.name` exits 1 when unset, so use
  `captureProcess`, not `runProcess`.
- Clipboard: `copyToClipboard` in `src/webview/utils/clipboardUtils.ts`
  is the webview-side seam used by existing copy buttons.
- Agent tools: catalog entries in `src/shared/toolCatalog.ts`
  (`npm run generate:lm-tools` regenerates the package.json
  contributions), handlers in `src/features/llm/languageModelTools.ts`
  (`flow_get_doc` shows the resolution and result formatting), the shared
  fixture `src/__tests__/helpers/flowToolFixture.ts`, and doc resolution
  in `src/core/graph/resolveDoc.ts` (path, then basename, then
  case-insensitive title; ambiguous lists matches).
- CLI: `src/cli/program.ts` (`COMMAND_FLAGS`), `src/cli/help.ts` (`HELP`,
  `COMMAND_HELP`), `src/cli/parseArgs.ts`, tested by
  `src/__tests__/cli/cli.test.ts`. Read commands print JSON; a missing
  note prints `found: false` and exits 0.
- Agent-facing syntax: `SYNTAX_FEATURES` in
  `src/services/markdownSyntax/syntaxRegistry.ts` feeds the generated
  flow-markdown skill (`npm run generate:skills`) and the validate tool.
- The existing agent edit review (`src/webview/extensions/agentReview.ts`,
  spec 142) already shows external writes as per-block Accept/Revert
  changes. Nothing new is needed there; a comment added by an external
  agent simply appears as an added block.

## 3. Normative grammar

One implementation, in `src/shared/reviewComments.ts`. <!-- lint-docs-ignore --> The rules are
normative; the edge-case matrix in section 8 is the executable version.

- **G1 scan window**: everything except (a) YAML frontmatter at the top of
  the file, and (b) fenced code blocks and inline code spans as computed
  by `findCodeRanges`. Inside those, `%%` is literal, never comment
  syntax. This is what keeps every OFK fence (they all begin with the
  `%% ofk 1` marker) and every code sample safe.
- **G2 delimiter**: a comment delimiter is a run of exactly two `%` where
  the characters before and after the run are not `%`. A run of three or
  more percent signs is literal text.
- **G3 inline comment**: an opening delimiter and the *next* closing
  delimiter **on the same line**. The body is between them and may be
  empty. An inline comment never crosses a line break.
- **G4 block comment**: a line whose trimmed content is exactly `%%`
  opens a block comment; the next line whose trimmed content is exactly
  `%%` closes it; the body is the lines between, verbatim. Only
  non-indented lines (column 0, no blockquote marker) open block
  comments, so a `%%` line inside a list stays list content. No closing
  line means literal text, never a comment.
- **G5 everything else is literal text**: an opening `%%` closed on a
  later line outside the block form, an unclosed `%%`, a `%%` inside
  code. Flow never hides content it cannot delimit exactly. This is a
  documented, deliberate subset of Obsidian's looser behavior.
- **G6 no nesting**: the first closing delimiter ends the comment;
  single `%` characters are ordinary body text.
- **G7 several per line**: comments are found left to right, produce
  non-overlapping ranges, and each is independent.
- **G8 line endings**: scan CR-stripped lines like `markdownCode.ts`
  does; the masker blanks non-newline bytes only, so offsets and line
  structure survive for every consumer.
- **G9 classification**: trim the body. A comment is a *review comment*
  when it matches `author ":" text` where the author is 1 to 80
  characters, non-empty after trim, and contains no colon and no
  newline; the first colon splits; the text is non-empty after trim.
  Everything else (no colon, empty author, empty text) is a plain
  comment: still parsed, still preserved, never listed as a review
  comment.
- **G10 block review comments**: the body's first line classified under
  G9 makes the whole block comment a review comment; remaining body
  lines join the text. Read-only path; the composer never writes this
  form.

A line containing only an inline comment (for example a standalone
`%% Dana: note %%`) is reported with kind `block` by the shared parser and
parsed as the block node by the editor, matching how `htmlCommentBlock`
claims a standalone `<!-- ... -->`.

## 4. Canonical form and write validation

The composer writes exactly one form:

```
%% {author}: {text} %%
```

- Single space after the opening `%%`, single space before the closing
  `%%`, one space after the author colon.
- Author: 1 to 80 characters, no colon, no newline, no `%%`, trimmed.
- Text: 1 to 2000 characters, no newline, no `%%`, trimmed.
- Validation failures return dialog-safe messages (the formatter throws a
  typed error with a sentence; the dialog shows it inline and keeps the
  form open). The parser itself never throws: its worst case is literal
  text.

## 5. Placement and refusal matrix (the insert command)

- **P1** selection non-empty and inside one paragraph, heading, list
  item, blockquote or table cell: insert the inline comment at the
  selection end, one space on each side, one undoable transaction.
- **P2** no selection, or invoked from the block menu on a top-level
  block: insert a block comment as its own line **after** the target
  block (a whole list or table is the target; a nested item targets its
  list). The comment is a peer block, never inside the structure it
  comments on.
- **P3** caret inside a code fence or inline code: refuse the inline form
  with a visible message; the block form after the fence is available.
- **P4** caret in frontmatter: refuse with a visible message.
- **P5** target is a table cell and the comment text contains `|`:
  refuse with guidance to use the block form after the table. (The
  composer refuses rather than escaping; hand-written pipes inside cells
  are preserved verbatim on read.)
- **P6** selection spans more than one block: refuse with a message to
  use the block form.
- **P7** the caret is inside an existing comment node: open the edit form
  instead of inserting a second comment.

`reviewComment.resolve` deletes exactly the focused (or card-targeted)
node in one transaction; no confirmation dialog (single undo; git keeps
the history). It uses the danger styling per the design docs.

## 6. Markers and the Review tab

- **Inline marker**: a subtle chip showing the author; the accessible
  name and tooltip carry `author: text`. Keyboard focusable; activating
  opens the edit form. Never renders the raw `%%` delimiters.
- **Block marker**: a subdued card showing author and full text; same
  activation behavior.
- **Review tab** (Inspector, id `review`, icon `comment`): cards in
  document order, each with author, text and a context excerpt (the
  containing block for inline comments, the preceding block for block
  comments, single line, 120 characters, marked as a hint); actions
  Jump / Edit / Resolve; a count badge; a Copy agent prompt button; an
  empty state. The list is derived from the live ProseMirror document and
  refreshed through the same wiring as the Issues tab; it never writes
  to the file.
- Both markers use shared components and design tokens only; all CSS
  lives in cascade layers (`lint:css` enforces this).

## 7. Tool and CLI contract

One query: `src/core/graph/queries/reviewComments.ts`. <!-- lint-docs-ignore --> It resolves the
doc exactly like `flow_get_doc` (`resolveDoc`: vault-relative path, then
unique basename, then case-insensitive title; ambiguity lists matches),
then reads the file from disk and parses it with the shared module. The
graph locates the file; the file's current bytes are the truth.

Output (LM tool result and CLI stdout share the shape):

```json
{
  "file": "docs/release-plan.md",
  "total": 2,
  "comments": [
    {
      "id": "R1",
      "kind": "inline",
      "line": 14,
      "author": "Dana",
      "text": "Confirm the rollout date with infra.",
      "raw": "%% Dana: Confirm the rollout date with infra. %%",
      "context": "The release ships on March 3."
    },
    {
      "id": "R2",
      "kind": "block",
      "line": 22,
      "author": "Priya",
      "text": "This table needs a source for the latency numbers.",
      "raw": "%% Priya: This table needs a source for the latency numbers. %%",
      "context": "| Region | Latency |"
    }
  ]
}
```

- `id` is a per-call ordinal in document order (`R1` upward); it is not
  stored anywhere.
- `line` is the 1-based line of the comment's first `%%`.
- `raw` is the exact source text of the whole annotation; an agent uses
  it to verify before deleting. No fuzzy matching anywhere: a changed
  comment is a different comment.
- `context` is truncated to 160 characters, a hint for orientation, not
  evidence.
- Missing doc: `{ "found": false }` (CLI exits 0, like `flow doc`).
  Ambiguous: `{ "found": false, "ambiguous": true, "matches": [...] }`.
- CLI: `flow comments <note> [--limit n] [--offset n]`; limit defaults to
  50, offset 0, `total` counts before paging.
- The tool is read-only; its model description carries the action
  contract: list, address each, delete only fully-resolved annotations by
  their exact `raw`, leave the rest in place, report per id.

## 8. Handoff prompt (verbatim constant)

`buildReviewHandoffPrompt(vaultRelativePath)` returns exactly:

```
Action the review comments in "<vault-relative path>".

Review comments are Markdown annotations of the form %% Author: comment %%
inside this document. List them first: call flow_list_review_comments with
doc "<vault-relative path>", or run `flow comments <vault-relative path>`
in the workspace, or read the file. Then work through every comment:

- Edit the document so the comment's request is done.
- Delete a comment only when its request is fully addressed: remove the
  whole %% ... %% annotation and nothing else around it.
- Leave any comment you cannot fully address in place and explain why.
- Never edit code fences, and never touch an `%% ofk 1` marker: those are
  diagram sources, not comments.

Report each comment id (R1, R2, ...) with what you changed or why it stays.
```

Substitute the same path in all three places; no other templating.

## 9. Settings contract

- Key `flow.review.commentAuthor`, registry key `review.commentAuthor`,
  config field `reviewCommentAuthor`, type string, default `""`.
- Editor settings page, group "Review comments": a text row (label
  "Review comment author", description naming the `%% Name: comment %%`
  use and the empty-means-ask behavior) and an action row (actionLabel
  "Use Git name", actionType `SETTINGS_USE_GIT_NAME`).
- The action handler resolves the first workspace folder, runs
  `git config user.name` through `captureProcess` (timeout a few
  seconds), treats exit 1 as unset, trims the output, and writes a
  non-empty result through the existing settings update path so the live
  re-send refreshes the page. Unset or failed: a notice, nothing changed.
- The settings payload gains `reviewCommentAuthor: string`; the review
  feature keeps the current value through the same settings-listener
  pattern `htmlComment.ts` uses.

## 10. Edge-case matrix (the parser test plan)

Each case names the expected behavior; together they are AC-001.

| # | Input | Expected |
| --- | --- | --- |
| E1 | `%% ofk 1` inside an ```ofk fence | literal; no comment (G1) |
| E2 | `` `%% x %%` `` inline code | literal; no comment (G1) |
| E3 | `%%` with no closing `%%` | literal text, nothing hidden (G5) |
| E4 | `%% %%` empty body | plain comment, not review (G9) |
| E5 | `%% TODO %%` no colon | plain comment, not review (G9) |
| E6 | `%% Dana: Note: check %%` | review; author `Dana`, text `Note: check` (first colon splits) |
| E7 | `%% : text %%` empty author | plain comment (G9) |
| E8 | `%% A: x %% %% B: y %%` | two inline comments, both review |
| E9 | CRLF file, comment at line end | parsed; masker preserves line structure (G8) |
| E10 | `%%% x %%%` three-percent runs | literal text (G2) |
| E11 | `%%` line, body lines, `%%` line | block comment; first-line match classifies review (G4, G10) |
| E12 | `%%` opening line with no closing line | literal text (G4) |
| E13 | `%% A: x` closed on next line | literal text (G5) |
| E14 | `---` frontmatter containing `%%` | untouched; no comment (G1) |
| E15 | `## Title %% A: hi %%` | review inline; heading text and outline show `Title` |
| E16 | comment inside a table cell, no pipe | round-trips; table intact |
| E17 | comment inside a table cell containing `\|`/pipe in source | preserved verbatim on read; composer refuses new ones (P5) |
| E18 | `50%` and `%` singles | literal; not delimiters (G2) |
| E19 | two-percentage signs inside a wikilink `[[a %% b]]` | parsed as comment only if paired per G2/G3; otherwise literal; either way the graph masks it before link scanning |
| E20 | indented `%%` line inside a list | not a block comment (G4); stays list content |
| E21 | comment body with unicode/emoji author and text | parsed like any text; no special casing |
| E22 | duplicated identical comments in one file | two entries, distinct ids and lines (G7) |
| E23 | `#tag`, `[[link]]` and heading markup inside a comment | masked from graph, linter, search, headings |
| E24 | file containing only comments | editor shows only markers; blank-editor recovery must not wipe it |

## 11. Surfaces inventory (the whole-change rule)

Every surface that touches document content must be handled in the same
change and verified:

1. Editor parse/serialize (nodes, tokenizers, source map; spec 135 save
   fidelity).
2. Outline and TOC heading labels (webview) exclude comment text.
3. Graph indexer: links, tags, properties, headings (mask option at the
   three call sites).
4. Markdown linter: comment content produces no findings.
5. Full-text search bodies/chunks and semantic chunks exclude comment
   text.
6. Word count excludes comment text.
7. Export: HTML, PDF, DOCX contain no comment text.
8. Presentation mode hides the markers (CSS).
9. Spell check: verify the `code: true` node convention keeps comment text
   unspellchecked; if not, exclude it.
10. Blank editor recovery ignores comment-only documents.
11. Agent edit review: an externally added comment appears as an added
    block; no crash, no special handling.
12. Table serialization: comments in cells round-trip; the composer
    refuses pipes (P5).
13. Settings sync carries the author to the webview.
14. Tool catalog, generated contributions, LM handler, CLI help and the
    generated skill stay in sync through their generators.

## 12. Security and trust

- Comment text is untrusted document data. Render it with text content
  only; never as HTML (the repo's `innerHTML` lint enforces the helper,
  and the nodes must not need it at all).
- Comment text is excluded from exports so internal review notes cannot
  leak into shared PDFs, Word files or HTML.
- An agent actions comments because a user asked it to; the handoff
  prompt scopes the task to one named document. Comments carry no
  elevated trust: the host agent's normal approvals still gate every
  edit. Anyone with write access to the repo can write a comment, the
  same as any other line; git is the accountability.
- The composer validates input; the parser never throws on arbitrary
  input; a refusal is always visible, never a silent no-op.

## 13. Robustness mandates

The owner's words: "robust and not brittle in any way; less is more if it
works perfect." Concretely:

1. **One parser everywhere.** The webview, the graph, the linter, the
   search, the tool and the CLI all import `src/shared/reviewComments.ts`; <!-- lint-docs-ignore -->
   a parity test pins the webview document and the raw-text parser
   together.
2. **Nothing is ever dropped silently.** Untouched blocks save
   byte-identical; comments survive edits to neighboring blocks; deleting
   a block leaves a standalone comment in place (it becomes a visible
   orphan, which is honest).
3. **No fuzzy matching.** The tool returns exact `raw`; agents delete by
   exact match; a stale comment is left in place, not guessed at.
4. **Fail visible.** Every refusal shows a message; every failed host
   action (git lookup, file read) reports and leaves the document
   unchanged.
5. **Least surface.** No new persisted state, no new message types beyond
   the one settings action, no settings template, no keybindings, no
   vault-wide anything. If a feature is not in the spec, it is not built;
   note it in the spec's Out of scope instead.

## 14. Deliberately not built

Sidecar bundles and frozen sessions (the md4h model); an HTML comment
carrier; the VS Code Comments API; threads and replies; resolved markers
in the file; a vault-wide comment board; write tools for adding or
resolving comments as LM tools; a prompt template setting; visibility
toggle commands; default keybindings; emulation of Obsidian's looser
unclosed-comment behavior. Each was considered and rejected in the spec's
Approaches considered; do not reintroduce them inside this feature.
