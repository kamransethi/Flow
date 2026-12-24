---
id: "0005"
title: "Document model and save fidelity"
status: active
date: "2026-06-23"
---

# ADR 0005 — Document model and save fidelity

## Rule

**Frontmatter keys.** Store the five core frontmatter keys (`status`, `icon`, `title`, `description`, `category`) lowercase in YAML and show them with capitalized labels in the Properties panel. Store and display custom keys exactly as the author wrote them.

- `CORE_KEYS` and `DISPLAY_LABELS` live in `src/webview/features/tocPane.ts`. <!-- lint-docs-ignore -->
- Loading builds a case-insensitive key map, so documents with `Status:` still fill the right slot; the next save writes the lowercase form.
- Adding a core field means updating `CORE_KEYS`, `DISPLAY_LABELS` and the field-type branch in `renderField` together.

**Category.** The `category` field takes one of 16 color names and nothing else: Red, Orange, Amber, Yellow, Lime, Green, Teal, Cyan, Sky, Blue, Indigo, Purple, Pink, Rose, Slate, Gray. Store the name as written (`category: Blue`); never add a free-text entry path or separate `color`/`label` sub-fields.

- `CATEGORY_COLORS` in `src/webview/utils/categoryStyles.ts` maps each name to `{ bg, color }`; adding a category is a new entry there.
- Unknown values fall back to `DEFAULT_CATEGORY_STYLE`.
- Colors with an existing accent token use `var(--accent-*)`; the rest are literal hex in `categoryStyles.ts`. No `--cat-*` tokens exist in `tokens.css`.
- Rendering: a dot in the meta bar and a pill in the Properties panel.

**Markdown syntax registry.** Describe the author-facing Markdown syntax once in `src/services/markdownSyntax/`. The agent skill, Problems-panel diagnostics and the Flow MCP `flow_validate_markdown` tool all derive from it; do not restate the syntax elsewhere.

- `syntaxRegistry.ts`: `SYNTAX_FEATURES` and `LINT_RULES` define each feature (syntax, when to use it, canonical example, rule codes).
- `markdownLinter.ts`: `lintMarkdown(text)`, a line-based scanner that skips frontmatter, fenced code, inline code and HTML comments and flags only definite mistakes (FM001 to FM010). New rules flag only output that renders literally, swallows content or loses data; no style suggestions, because diagnostics run on every `.md` in the workspace.
- FM010 checks panel icon ids against the build-generated `dist/icons/index.json` via `iconCatalog.ts`, and is skipped if the index is unavailable; it is the linter's only file read and reads only extension files.
- `skillSections.ts`: `SKILL_SECTION_GENERATORS`, the generated blocks of `skills/flow-markdown/SKILL.md`.
- The module imports no `vscode` and nothing from `src/editor/`, `src/features/` or `src/webview/`, so host and MCP server both bundle it.
- The skill carries a `content-hash` of its body in frontmatter metadata, not an extension version. A skill without the `generated-by: flow-editor` marker is team-owned and never touched. It is written only to the repository, only when the user clicks the status bar item or runs the command; no global (home-folder) skills.

**Minimal Markdown escaper.** `installMinimalMarkdownEscaper(MarkdownManager.prototype)` (`src/webview/utils/markdownEscaper.ts`) runs once at module load of `src/webview/core/editorExtensions.ts`, replacing `@tiptap/markdown`'s `encodeTextForMarkdown` with `escapeMarkdownText`: a backslash only where the next parse would read the character as syntax (CommonMark emphasis flanking, link/wikilink/footnote brackets, tag-like `<`, an `&` starting a valid character reference, line-leading block markers, a heading's closing `#`). Adjacent text nodes with the same marks are escaped as one run; an unknown neighbour makes adjacent characters escaped. It wraps `renderNodeToMarkdown` to track ancestors (table cell, list item). Code marks and code blocks are left as they are.

- **Character references.** A `characterReference` mark (`src/webview/extensions/characterReference.ts`) with an inline Marked tokenizer reads every valid reference in prose (named ones by the HTML5 list through the DOM, `readCharacterReference`). The document holds the decoded character, so editor, find, spell check and exports (PM JSON walker for HTML/PDF/DOCX, `getHTML` for copy) see `&`, `©`; the `raw` attribute keeps the source form, and the escaper and GFM table-cell serializer write `raw` back while the text equals the decoded character, escaping normally after an edit. Typed reference-like text is escaped as `\&copy;`. The mark is `inclusive: false`, renders no Markdown delimiters and a bare `<span data-character-reference>` in HTML. References inside code spans, code blocks, link destinations and raw HTML stay as written.
- **Hard breaks.** StarterKit's `hardBreak` is extended (`src/webview/extensions/hardBreakMarkdown.ts`) with a non-rendered `markdownBreak` attribute read from the `br` token's raw source (`backslash`, `spaces`, `newline`) and written back the same way; a break with no marker saves as `\` + newline.
- **Save contract.** `getEditorMarkdownForSync` throws `MarkdownSerializationError` when a block serializer throws or returns a non-string. Writing callers (save and debounced sync, frontmatter sync, frontmatter "save anyway") send no content and show one error per failure episode through `showError` / `SHOW_ERROR`; each failure posts `SAVE_BLOCKED` and the host marks the document dirty without changing its text (`DocumentSync.markDirty`: an insert and its removal), so closing prompts instead of dropping edits. Comparing callers treat the document as changed.
- **Frontmatter gap.** `FrontmatterService.getBodySeparator` records the blank lines between the closing `---` and the body on load; `restoreFrontmatter` writes them back.

**Preserve untouched source.** Every full load goes through `setMarkdownContentWithoutHistory` (`src/webview/core/editorExtensions.ts`), which calls `recordLoadedSource(editor, markdown)` (`src/webview/utils/blockSourceMap.ts`). The baseline is the raw LF file body plus the JSON of each loaded top-level content block (empty paragraphs and blank-line placeholders are blank lines, not blocks), held in a `WeakMap` keyed by the editor. The raw text is recorded with the preprocess function and source-map slices parse through the same preprocess, so unknown HTML the editor strips on load (`<details>`, `<abbr>`) is still written back for untouched blocks. Slice ranges are built lazily on the first save and cached until the next load:

- A private `Marked` lexer splits the body into top-level tokens whose `raw` strings tile the body exactly; each token, or a run of up to 24 consecutive tokens for multi-token extensions, is parsed alone with the editor's own `markdown.parse` (with the document's link definitions appended) and must produce exactly the blocks of the whole-body parse at that position; the whole-body parse must match the loaded document's block count and types. Any mismatch makes the map unavailable for that load.
- `getEditorMarkdownForSync` (`src/webview/utils/markdownSerialization.ts`) matches current blocks to the baseline by JSON (common prefix and suffix, then an LCS over a bounded middle). Matched blocks write their source slice; text between matched neighbours (blank lines, link definitions) is kept verbatim while their blank-line count is unchanged; other blocks use the block serializer and the minimal escaper, joined with standard separators. An in-place edit changing only the characters of one text run patches the block's original source instead, keeping its style (`_emph_`, `*` bullets, setext), used only when the patch parses to the serializer's content for the new block. Text after the last block (trailing newlines) is kept; the full-document path (`compressTables` / `trimBlankLines`, which normalise the whole file) keeps the source's trailing newline.
- A block whose text serializes to nothing aborts the save instead of counting as a blank line, unless every block is empty. `MarkdownSerializationError` still aborts on both paths; a block written from its source is never serialized, so it cannot block the save.
- Fallback: no map, a map that cannot be built, or no block matching the baseline serializes every block as before with one `console.warn` naming the reason (`Untouched source not used, serializing every block: …`).
- **Minimal host edit.** `DocumentSync.applyEdit` (`src/editor/handlers/documentSyncHandler.ts`) calls `computeMinimalTextEdit` (`src/shared/minimalTextEdit.ts`): common prefix and suffix of the LF-normalised document and webview text, mapped back to original offsets (never inside a `\r\n` pair or surrogate pair), replacement converted to `document.eol`. One `WorkspaceEdit` with one ranged `replace`; equal text issues no edit; text outside the range keeps its line endings.

**Editor-only NodeView markup in export.** Do not extract NodeView DOM from the live editor for export. When a feature renders UI only in a TipTap NodeView and that UI must appear in exports, rebuild it by post-processing serialized HTML in `buildExportHTML()` in `src/features/exportStyles.ts`.

- The existing case is `injectAlertHeaders()`, keyed on the `data-alert-type` attribute emitted by the node's `renderHTML()`, which must stay stable; it runs before renderer-specific patching so PDF and DOCX both get it. Injected DOCX colors use flat hex, not `rgba`.
- Alert nodes also feed `src/features/documentSerializer/extensions/githubAlert/serialize.ts`, which reads `node.attrs.alertType`; keep that attr in sync with `src/webview/extensions/githubAlerts.ts`.

## Enforcement

Frontmatter, category and NodeView-in-export rules are review only. `@roundtrip` Playwright (`npm run test:roundtrip`, `src/__tests__/playwright/syntax-registry-roundtrip.spec.ts`) round-trips every canonical example through the real webview bundle; updating `SYNTAX_FEATURES` is required and the test fails if an example no longer survives a save. Export behaviour is covered by `src/__tests__/features/exportStyles.test.ts`.

Jest: `webview/utils/markdownEscaper.test.ts`, `webview/characterReferenceExport.test.ts`, `webview/saveFidelitySync.test.ts`, `webview/serializationFidelity.test.ts`, `integration/flowRoundTripFixture.test.ts`, `services/markdownSyntax/skillGenerator.test.ts`, `webview/core/editorSyncAbort.test.ts`, `webview/core/frontmatterSaveOverride.test.ts`, `webview/core/frontmatterRoundTrip.test.ts`, `editor/handlers/editSaveHandler.test.ts`, `editor/handlers/documentSyncHandler.test.ts`, `webview/utils/preserveUntouchedSource.test.ts` (fixture `fixtures/preserve-untouched-source/mixed-large.md`), `preserveUntouchedSourceEdits.test.ts`, `preserveUntouchedSourceFrontmatter.test.ts`, `preserveUntouchedSourceFallback.test.ts`, `blockSourceMap.test.ts`, `editor/handlers/documentSyncHandlerApplyEdit.test.ts`. VS Code E2E: `e2e/31-save-fidelity.spec.ts`. Playwright: `playwright/save-fidelity.spec.ts`. <!-- lint-docs-ignore -->

## Why

The save path rewrote prose that had no syntax in it and lost hard breaks; a post-pass over Markdown cannot tell an escaper backslash from a needed one, so replacing the one method that encodes text keeps the rest of the upstream serializer. Decoding a character reference to plain text made `AT&T` and `AT&amp;T` read as the same text, so a mark carries the source form for the file while display and exports see the decoded character. Even with the minimal escaper, styles the serializer normalises were rewritten in untouched blocks, and replacing the whole host document rewrote every line; splicing untouched blocks and applying one minimal host edit is how untouched bytes survive. Core frontmatter keys and a fixed category vocabulary need predictable values for tooling and templates, and three consumers of Markdown syntax knowledge would drift if written three times. NodeView DOM is discarded by `editor.getHTML()`, so post-serialization injection keyed on `data-*` attributes keeps export independent of TipTap's rendering lifecycle.

## Consequences

- Opening and saving a document with uppercase core keys rewrites them to lowercase (one-way); the Properties panel always renders a fixed set of core rows. The category vocabulary is fixed, and because the stored value is the display name, renaming an entry orphans old documents onto the default style.
- `src/services/` holds a stateless module as well as singletons; it qualifies because it registers nothing and must be importable by the MCP server.
- The escaper patch depends on two `@tiptap/markdown` method names (`encodeTextForMarkdown`, `renderNodeToMarkdown`); an upgrade must keep `markdownEscaper.test.ts` and `saveFidelitySync.test.ts` green, or the install is a no-op and those tests fail. Character references export as plain text on purpose (`architecture/documentModelParity.test.ts`).
- Untouched blocks are no longer normalised on save; documented normalisations apply only to edited blocks, so the one-time dropped-backslash diff happens only in edited blocks. The first save after a load parses each block once more (lazily, not on open); large documents pay that once per load.
- Text-patching an edited block depends on the patch re-parsing to the serializer's content; edits that add marks, split or join nodes, or touch escaped text are re-serialized whole. Out of scope: agent-review revert, `copyMarkdown`, export and the MCP server.
- Any new NodeView-only UI that should export needs its own injection step in `exportStyles.ts`; export fidelity guidance lives in `harness/docs/ABSTRACTIONS.md` § Export fidelity.

## Alternatives rejected

- Uppercase frontmatter keys everywhere, or no normalization: breaks lowercase YAML convention, or shows `Status` and `status` as duplicate rows.
- Free-text category tags or separate `color` and `label` sub-fields: typo-prone with no color, or heavier YAML than needed.
- Headless TipTap round-trip as markdown validator: diffs show normalization noise and the MCP bundle needs jsdom plus the editor schema. Mermaid validation needs the full `mermaid` package. Global skills auto-installed on activation write outside the workspace without consent.
- Extracting NodeView DOM before serialization couples to TipTap internals; putting all chrome in `renderHTML()` compromises both editor and export.
