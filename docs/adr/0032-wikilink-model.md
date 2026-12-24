---
id: "0032"
title: "One wikilink model: syntax, aliases, fragments and rename repair"
status: active
date: 2026-12-19
---

# ADR 0032 — One wikilink model: syntax, aliases, fragments and rename repair

## Rule

1. **One shared parser.** `src/shared/wikilinkSyntax.ts` parses target,
   `#heading`/`#^block` fragment, `|alias` and `!` embed, including the GFM
   table-escaped pipe. Every consumer uses it: TipTap tokenizer/input/paste
   rules, indexer, preview/title handlers, Link Health, rename and heading
   rewrite planners.
2. **Structured link data.** `graph.json` schema version 11 stores per-document
   frontmatter aliases and block ids plus per-link `fragment`, `alias` and
   `embedded` fields (the live sql.js schema has matching columns/tables).
   Older graphs re-index once; missing fields default to empty/false.
3. **Aliases resolve like filenames.** `noteResolution.ts` checks exact
   path/suffix, filename, frontmatter alias (`aliases` or `alias`), then title.
   Aliases are case-insensitive and participate in ambiguity and nearest-note
   tie-breaking like every other target.
4. **Block references.** `src/shared/blockRefs.ts` reads `^id` markers outside
   code. `#^id` links resolve, preview, suggest and health-check as block
   targets; the editor scroll helper handles both heading and block fragments.
   Embed cards transclude full notes, heading sections, blocks and inline
   images (with `width`/`widthxheight` sizing), expanding nested note embeds
   host-side to depth 3 and replacing cycles with a notice.
5. **One confirmed rename plan.** `handleDocumentRename` only updates the graph
   database. The rename guard's single pure plan rewrites markdown links and
   every wikilink form (basename, folder path/suffix, anchors, aliases, embeds,
   case-insensitive) in one undoable edit, behind the existing
   `flow.linkGuardian.autoFixOnRename` prompt; folder moves follow too. The
   heading guard repairs wikilink heading fragments with markdown anchors, and
   the delete guard counts both link types.
6. **Safe note creation.** Creating a note from a broken link strips its
   fragment, validates path segments (rejects traversal and Windows-invalid
   names), creates missing folders, honours `wikilinks.newNoteLocation` /
   `wikilinks.newNoteFolder` (same folder, workspace root or custom folder),
   and opens the new note in the Markdown editor. Non-Markdown targets open in
   their own viewer instead of being forced through Flow's Markdown editor.
   The link popover offers open-to-side, Markdown ⇄ wikilink conversion and
   label-preserving copy; HTML export renders wikilink anchors and image
   embeds. Unlinked mentions (title matches with no link) appear in the
   Inspector Links tab with their source snippet.
7. **Attachment indexing.** Linkable attachments and images use the same
   stat-only graph resource path as text resources (binary/image files are
   never read as text), so the editor, picker, typed-link resolution and Link
   Health agree. The picker ranks fuzzy matches over titles, paths and aliases
   with recent/same-folder boosts, keeps the typed `|label`, supports heading
   and block queries, and always offers a Create entry for a non-empty query.

## Enforcement

`src/shared/wikilinkSyntax.ts` and `src/shared/blockRefs.ts` are the only
parsers; the graph, editor and Link Guardian tests cover alias/fragment/embed
resolution and the single rename plan. `npm run lint:all` enforces message,
type and architecture rules.

## Why

Wikilinks were parsed with separate regexes in the webview tokenizer, the
indexer, Link Health, rename rewriting, the heading guard and the picker.
Resolution supported filenames and titles but not frontmatter aliases; link
rows discarded `#heading`/`#^block` fragments, aliases and embed flags, so
health and repair recovered fragments from line context. Two rename handlers
could rewrite the same file, one silently and one behind a prompt, and neither
covered every wikilink form or folder moves.

## Consequences

- Stale v9 graphs re-index once after upgrading (hash/indexed times cleared).
- Link rows and `graph.json` grow modestly (three short columns/fields).
- Rename repair for wikilinks is now offered in the unified prompt rather than
  applied silently; dismissing it leaves the links visibly broken in Link
  Health.
- Editable inline transclusion and block-embed rendering remain separate work;
  this ADR only makes the link model and read-only references consistent.
