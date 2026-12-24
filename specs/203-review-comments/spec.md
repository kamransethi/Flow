# Feature Specification: review-comments

**Spec**: `203-review-comments`
**Mockup**: `(manual)`
**Created**: 2026-12-22
**Status**: Implemented (2026-12-22)
**Workflow**: spec-kit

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

- **Goal**: Reviewers can leave review comments checked into the Markdown
  itself, in the Obsidian comment syntax `%% Author: comment %%`. Flow
  renders them as subtle annotations instead of literal text, preserves
  them byte-for-byte on save, lists them in a Review tab of the properties
  panel, and exposes them to AI agents through a read-only Language Model
  tool, a CLI command and a copyable handoff prompt, so another user or an
  agent can action each comment and delete the ones it resolved.
- **Scope**: (1) one pure shared parser/formatter/masker with a single
  normative grammar; (2) TipTap inline and block comment nodes modeled on
  the HTML comment extension; (3) masking so no content consumer (graph,
  linter, search, headings, outline, word count, export) treats comment
  text as document content; (4) an author setting on the Editor settings
  page with a Use Git name action; (5) editor commands: add, edit, resolve,
  next, previous, copy agent prompt; (6) a Review tab in the Inspector; (7)
  the read tool `flow_list_review_comments` and the CLI command
  `flow comments <note>`, both from one query implementation; (8) the
  generated agent skill documents the syntax and the action contract.
- **Assumptions / exclusions**: The file is the only storage: no database,
  no sidecar, no identifiers written into the file. Resolve deletes the
  annotation; git history is the audit trail. `%%` renders as literal text
  on GitHub and other non-Obsidian renderers, which the owner accepts.
  No authentication, no threads, no resolved markers, no vault-wide board,
  no write tools. Flow writes only the single-line canonical form; longer
  hand-written Obsidian comments are accepted on read and preserved.
- **Confirmed paraphrase** (owner, 2026-12-22): (1) `%% Author: comment %%`
  is the only format and GitHub visibility is accepted; (2) resolve is by
  deletion; (3) the first release covers inline markers, CLI support for
  agent actioning and a Review tab in the properties panel; (4) the author
  is a setting on the Editor settings page with a button that fills it from
  the name configured in Git; (5) both inline and block comments are
  supported; (6) agents get the read tool (LM tool and CLI) and a prompt,
  nothing that writes. The owner added: "robust and not brittle in any way;
  less is more if it works perfect."

## Approaches considered

- **Sidecar feedback bundle (the markdown-for-humans model).** A frozen
  source snapshot, exact evidence anchors, screenshots and a sealed handoff
  file under a dot-folder. Rejected: the owner wants comments checked into
  the document itself, traveling with git and surviving a clone; nothing
  sealed, nothing extra on disk. Flow borrows only the experience ideas
  (ordered comment rail, per-item reporting in the handoff, never fuzzy
  match, evidence is data).
- **HTML comment carrier `<!-- review: ... -->`.** Hidden on GitHub as well
  as Obsidian. Rejected: the owner chose the Obsidian format; Flow's
  existing HTML comment surface stays untouched and unoverloaded.
- **VS Code Comments API threads.** Rejected: Flow's editor is a custom
  editor webview, the API stores threads outside the file, and threads do
  not check in.
- **In-file resolved markers and reply threads.** Rejected: resolve
  deletes; git is the audit trail; replies are out of scope for v1.
- **Vault-wide review board and agent write tools.** Deferred by owner
  decision: minimal robust core first.
- **Chosen**: one pure parser, two TipTap nodes, one Inspector tab, one
  read-only query exposed on two surfaces (LM tool and CLI), one fixed
  handoff prompt, no new persisted state anywhere.

## Problem

Flow renders `%% ... %%` as literal text, has no comment model, and agents
have no structured way to discover review comments. Teams that check
Markdown into git need review comments that travel with the file, stay
hidden in reading tools (Obsidian hides this syntax in its reading view),
and can be actioned by another person or an AI agent that edits the file
and deletes the annotations it resolved. Comment systems that live outside
the file (VS Code comment threads, sidecar feedback bundles) do not survive
a clone and are invisible to workspace-unaware agents.

## User scenarios

- As a reviewer, I select a sentence, run **Add review comment**, type the
  comment and save, so the file contains exactly
  `%% Dana: Confirm this SLA with infra. %%` next to that sentence and the
  git diff shows only the added annotation.
- As a reviewer, I put the caret on a table or code fence and run the
  command from the block menu, so the comment lands as its own line after
  the block and never inside it.
- As a reader, I open the same file in Obsidian, so the comment is
  invisible in reading view and the file round-trips unchanged.
- As a reviewer, I open the Review tab, so every comment is listed with
  author, text and context; Jump scrolls to it, Resolve deletes it (one
  undo), and Copy agent prompt puts a handoff prompt on my clipboard.
- As an agent (Copilot in VS Code, or Claude Code/Codex in a terminal), I
  receive that prompt, list the comments with
  `flow_list_review_comments` (or `flow comments <note>`), edit the
  document to address each one, delete only the annotations I fully
  resolved, and report per comment id.
- As the document owner, I review the agent's edits with Flow's existing
  agent edit review (Accept/Revert per block), and any comment the agent
  could not resolve is still listed in the Review tab.

## Requirements

- **FR-001**: One pure shared module `src/shared/reviewComments.ts` <!-- lint-docs-ignore -->
  (no vscode, no DOM, usable by host, webview and CLI) implements the
  normative grammar in [assessment.md](assessment.md): (a) find Obsidian
  comment ranges outside frontmatter, fenced code and inline code, where
  an inline comment is a same-line `%% ... %%` pair with delimiters that
  are runs of exactly two percent signs, and a block comment is a line
  whose trimmed content is exactly `%%` closed by the next such line;
  everything else stays literal text; (b) classify a comment as a *review*
  comment when its trimmed body is a non-empty author, one colon, and
  non-empty text (the first colon splits; the author contains no colon);
  (c) mask comments to same-length blanks for scanners; (d) format and
  validate the canonical single-line form `%% Author: text %%`, refusing
  empty author or text, a colon in the author, newlines and `%%` inside
  the input, with messages safe to show in a dialog.
- **FR-002**: Two TipTap nodes (inline and block) mirror
  `src/webview/extensions/htmlComment.ts`: raw source kept as node text,
  markdown tokenizers claim the syntax outside code, serialization emits
  the stored raw text verbatim, and untouched blocks keep their exact
  source on save (spec 135). Frontmatter, code blocks and diagram/modeler
  fence bodies never receive inline comments.
- **FR-003**: Comment content is never document content. Graph links,
  tags, properties and headings, the markdown linter, full-text search
  bodies and chunks, semantic chunks, outline and TOC heading labels, word
  count, exports (HTML, PDF, DOCX) and presentation mode all exclude
  comment content. Comment text renders as text, never as HTML.
- **FR-004**: New string setting `flow.review.commentAuthor` (default
  empty) on the Editor settings page, with a **Use Git name** action that
  reads `git config user.name` in the workspace through the subprocess seam
  and stores the result through the existing settings update path; an unset
  or failed lookup leaves the setting unchanged and shows a notice. The
  value reaches the webview through the existing settings sync.
- **FR-005**: Editor commands. `reviewComment.insert` opens the Flow
  dialog form (Author required, prefilled from the setting; Comment
  required) and inserts inline after a selection inside one paragraph,
  heading, list item, blockquote or table cell, or as its own line after
  the target top-level block when invoked without a selection or from the
  block menu. It refuses with a visible message inside code and frontmatter
  and for multi-block selections, and rejects `|` in a comment targeting a
  table cell with guidance to use the block form. `reviewComment.edit`
  reopens the form prefilled and replaces the node in place.
  `reviewComment.resolve` deletes exactly that node in one undoable
  transaction. `reviewComment.next` and `reviewComment.previous` move focus
  between comments. No default keybindings.
- **FR-006**: A **Review** tab in the Inspector lists every review comment
  in document order with author, text and a context excerpt of the
  surrounding block; actions per card: Jump (scroll and select), Edit,
  Resolve (danger-styled); a count badge; a **Copy agent prompt** button;
  an empty state when none. The list derives from the live editor document
  and never writes to the file.
- **FR-007**: Inline comments render as a subtle chip showing the author
  (full text in the accessible label and tooltip); block comments render as
  a subdued card showing author and text; both are keyboard focusable and
  open the edit form on activation; presentation mode hides both; styling
  uses design tokens and cascade layers only.
- **FR-008**: Read-only LM tool `flow_list_review_comments` takes a doc
  identifier with `flow_get_doc` resolution semantics (vault-relative path,
  unique basename, or title) and returns `{ file, total, comments }` where
  each comment carries a per-call id (`R1` upward), kind, 1-based line,
  author, text, exact raw source and a truncated context excerpt. A
  missing doc returns `found: false`; an ambiguous identifier lists the
  matches. Package contributions are regenerated from the catalog.
- **FR-009**: CLI command `flow comments <note> [--limit n] [--offset n]`
  prints the same JSON shape from the same query implementation, resolves
  notes like `flow doc`, prints `found: false` with exit 0 for a missing
  note, and is listed in the CLI help.
- **FR-010**: A pure builder produces the fixed, provider-neutral handoff
  prompt in [assessment.md](assessment.md), naming the document path.
  `reviewComment.copyPrompt` (command palette and Review tab button) copies
  it to the clipboard and confirms. No template setting.
- **FR-011**: The syntax registry gains a `review-comments` entry so the
  generated flow-markdown skill documents the syntax, and the tool's model
  description carries the same action contract: list, address, delete only
  what is fully resolved, leave the rest, report per id.

## Clarifications

- **Mockup**: `(manual)`. The owner validated the UX direction in session;
  the implementer follows existing Flow component patterns (Inspector tabs,
  dialog forms, badges, danger styling) per the design docs and asks
  before diverging from the behavior described here.
- The per-call ids `R1` upward exist only in tool/CLI output; nothing is
  written to the file.
- If the author setting is empty, the composer opens with an empty
  required Author field; there is no hidden fallback.
- Multi-line block comments are parsed and preserved on read; the composer
  writes only the single-line canonical form.
- No new markdown lint rule is added for `%%`; unclosed or non-matching
  `%%` simply stays literal text (the grammar in
  [assessment.md](assessment.md) is a documented subset of Obsidian).
- The standalone MCP server picks the tool up through the shared catalog;
  no MCP-side work happens in this repo.

## Acceptance criteria

- **AC-001** (FR-001): The parser unit suite passes the full edge-case
  matrix in [assessment.md](assessment.md) (code fences including the OFK
  `%% ofk 1` marker, inline code, frontmatter, unclosed, empty body,
  no-colon body, colon inside text, several comments per line, CRLF,
  three-percent runs, block form, no closing block line, unicode).
- **AC-002** (FR-001, FR-002): Round-trip tests prove fixture documents
  with comments in paragraphs, headings, list items, table cells and block
  positions reload and re-save byte-identical while untouched; editing a
  neighboring block preserves the comment; a comment-only document is not
  wiped by blank-editor recovery.
- **AC-003** (FR-003): A document whose comments contain wikilinks, tags
  and heading-like text indexes with zero links, tags or headings from
  comment content; the linter reports nothing for comment content; search
  bodies and semantic chunks exclude it; outline and TOC labels exclude
  it; word count excludes it; exported HTML, PDF and DOCX contain no
  comment text; presentation mode hides the annotations.
- **AC-004** (FR-004): The settings row appears on the Editor page; the
  Use Git name action fills the field from `git config user.name` in
  injected-process unit tests (success, unset exit code, git missing) and
  leaves the setting unchanged on failure; `SETTINGS_UPDATE` carries the
  value to the webview.
- **AC-005** (FR-005): Command tests prove insertion inline after a
  selection, insertion as its own line after a target block, visible
  refusals inside code and frontmatter and for multi-block selections,
  `|` rejection inside table cells, edit-in-place, and resolve deleting
  exactly one node in one undoable transaction.
- **AC-006** (FR-006, FR-007): A browser test drives a fixture document:
  the tab lists every comment in order, Jump scrolls and selects, Edit
  changes the rendered marker and the saved text, Resolve removes the
  comment and the count drops, Copy agent prompt succeeds, and markers
  are keyboard focusable with an accessible label.
- **AC-007** (FR-008): The LM tool returns the correct list (ids, kind,
  line, author, text, raw, context) over the shared tool fixture, returns
  `found: false` for a missing doc and lists matches for an ambiguous
  one; regenerated contributions and the parity tests stay green.
- **AC-008** (FR-009): The CLI test proves `flow comments <note>` prints
  the same shape, honors paging, prints `found: false` with exit 0 for a
  missing note, and the help lists the command.
- **AC-009** (FR-010): A unit test proves the prompt builder output equals
  the fixed text with the path substituted, and a browser test proves the
  button copies it.
- **AC-010** (FR-011): After the generators run, the generated skill
  contains the review-comments entry and the tool description carries the
  action contract.

## Out of scope

- Vault-wide comment board or cross-file listing.
- Threads, replies, resolved markers, or any state written into the file
  beyond the comment itself.
- An HTML comment carrier format, or converting between formats.
- Write tools (adding or resolving comments as LM tools); agents edit the
  file with their own tools.
- A prompt template setting; visibility toggle command; default
  keybindings.
- The VS Code Comments API.
- Emulating Obsidian behavior for unclosed or free-form multi-line `%%`
  beyond the two forms defined in the grammar.

## Testing

- Layer: `harness/docs/TESTING.md § Which layer verifies your change?`
- Proof: pure parser/masking/prompt/query suites in Jest; webview node,
  command and tab suites in Jest; settings handler with an injected
  process seam; LM tool integration over the shared tool fixture; CLI
  coverage in the existing CLI suite; browser coverage in Playwright plus
  the matched e2e; visual baselines refresh with the webview change.
  AC-001 through AC-010 map to those suites one-to-one as listed in
  [tasks.md](tasks.md).
- `npm run gate`.

## Files

<!-- lint-docs-ignore-start -->

| File | Role |
| --- | --- |
| `src/shared/reviewComments.ts` (new) | Grammar, classification, masking, canonical formatter, handoff prompt builder |
| `src/shared/markdownCode.ts` | New masking option for Obsidian comment ranges |
| `src/webview/extensions/obsidianComment.ts` (new) | Inline and block nodes with tokenizers and raw-exact serialization |
| `src/webview/extensions/obsidianComment.css` (new) | Marker styling, tokens and cascade layers |
| `src/webview/core/inspectorTabs.ts` | Tab id union gains `review` |
| `src/webview/features/reviewTab.ts` (new) | Review tab cards, actions, count, prompt button |
| `src/shared/editorCommandMeta.ts`, `src/webview/core/editorCommands.ts` | Command registrations and implementations |
| `src/config/extensionConfig.ts`, `src/config/settingsRegistry.ts` | `review.commentAuthor` setting |
| `src/webview/settings/pages/editorPage.ts` | Settings rows: author text and Use Git name action |
| `src/shared/messageTypes.ts`, `src/shared/payloads/settingsPayloads.ts` | `SETTINGS_USE_GIT_NAME` message; author field in the settings payload |
| `src/editor/SettingsPanel.ts` | Settings handler registry entry for the git-name action |
| `src/core/graph/indexer.ts` | Mask comments at the existing masked-scan call sites |
| `src/services/markdownSyntax/markdownLinter.ts` | Ignore comment content when scanning |
| `src/services/markdownSyntax/syntaxRegistry.ts` | Agent-facing syntax entry |
| `src/shared/headingUtils.ts`, `src/core/graph/graphHeadings.ts` | Heading text excludes comments |
| `src/features/documentExport.ts`, `src/webview/utils/exportContent.ts` | Comment nodes excluded from exports |
| `src/webview/features/presentation.css` | Presentation hides markers |
| `src/shared/toolCatalog.ts` | `flow_list_review_comments` entry |
| `src/core/graph/queries/reviewComments.ts` (new) | One query for LM tool and CLI |
| `src/features/llm/languageModelTools.ts` | LM tool handler |
| `src/cli/program.ts`, `src/cli/help.ts`, `src/cli/parseArgs.ts` | `comments` command |
| Generated: `package.json` contributions, settings schema, bundled skill | Through their generators only |

<!-- lint-docs-ignore-end -->
