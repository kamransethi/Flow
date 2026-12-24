# Link Integrity assessment — why the Link Guardian misses corrections (2026-12-22)

Owner ask: "Users change doc names and folders, or delete docs linked in vault
markdown, and the editor misses making these corrections. For renames or moves
the editor should just fix the backlinked files using the graph." This is the
audit behind spec 202, with the recommended plan recorded in [spec.md](spec.md)
and [plan.md](plan.md).

## What exists today — the engine is sound

| Piece | Where | State |
| --- | --- | --- |
| Per-document content `hash` + stored `headings` in the graph DB | `src/core/graph/sqlEngine.ts:124` (`documents.hash`, `headings` table) | The exact primitives needed to detect moves and heading changes |
| Rename plan builder: backlink rewrite, moved files' own relative-link rebase, nested files of a moved folder, cancellable progress | `src/features/flow/linkGuardian/renameEditPlan.ts` | Tested (`renameEditPlan.test.ts`, `folderRenamePlan.test.ts`) |
| Fully automatic in-editor rename repair (no prompt) | `document:renamed` (`flowInit.ts:120`) → `handleDocumentRename` (`flowIndexer.ts:267`): rewrites wikilinks + markdown links vault-wide | The behaviour users expect everywhere |
| Watcher coordination, burst debounce, rename shadow-event guard | `FlowIndexService` (`flowIndexService.ts`): 200 ms change debounce, 5 s rename guard set | Reusable as the correlation host |
| Heading-rename confidence heuristics (pure, tested) | `headingRenameGuard.ts` (`diffHeadings`, similarity ≥ 0.5, body-unchanged signal) | Reusable for any content source |
| Ignore list, fix candidates, broken-links panel, CLI + LM repair tools | `linkIgnore.ts`, `linkHealthFix.ts`, `brokenLinksPanel.ts`, `core/graph/writeTools.ts` (link replace with dry-run) | The report/repair fallback path |

## Ranked reliability holes

1. **External renames/moves never trigger repair.** The rename guard wires
   `vscode.workspace.onDidRenameFiles` (`renameGuard.ts:63`), which fires only
   for operations made inside VS Code's Explorer. OS-level renames, `mv`, git
   checkouts, sync clients appear to the raw watcher as delete+create, and
   `handleFileDeleted` (`flowIndexService.ts:294`) just prunes the DB row. No
   repair is attempted. This is the dominant cause of "the editor missed it".
2. **Fixes on closed files may never reach disk.** The guards apply fixes via
   `vscode.workspace.applyEdit` on files that are not open, which leaves them
   dirty in memory, unsaved. The follow-up `reindexFile` then reads the *old*
   disk content (`flowIndexer.ts:65`) and skips indexing because the hash is
   unchanged — so even the claimed graph refresh is a no-op. If the invisible
   dirty document is discarded, the fix is silently lost. Latent data-loss flaw
   in `applyRenamePlan` (`renameGuard.ts:252-261`) and
   `applyAnchorRewrite` (`headingRenameGuardListener.ts:184-194`).
3. **Explorer-rename repair is opt-in via a transient prompt.** Miss the
   "Fix now" click and nothing is repaired or remembered
   (`renameGuard.ts:111`). Inconsistent with the in-editor rename, which
   auto-applies.
4. **Wikilink backlinks are not fixed on Explorer renames.** The guard queries
   `getAllMarkdownLinks()`, which filters `link_type = 'markdown'`
   (`database.ts:904`). Fix already written on the unmerged `wikilinks-core`
   branch (`collectWikilinkBacklinks` in its `renameGuard.ts`).
5. **Deletes warn but fix nothing, and external deletes do not even warn.**
   `onWillDeleteFiles` is Explorer-only (`deleteGuard.ts:53`); a folder delete
   spams one notification per file.
6. **Heading repairs only trigger on saves through VS Code.** The baseline is
   captured in `onWillSaveTextDocument` (`headingRenameGuardListener.ts:92`);
   external editors and agents change headings with no detection.
7. **Graph-not-ready drops events silently.** After the 30 s
   `GUARD_GRAPH_WAIT_MS`, `if (!db) continue` (`renameGuard.ts:141`) discards
   the rename.
8. Minor: a move across workspace folders computes `oldRel` against the wrong
   root (`renameGuard.ts:151`).

## The apply-window permutations (owner's question, thought through)

When a fix lands, each affected file is in one of these states. The rule that
follows: **write to whichever copy is authoritative; never write disk under a
dirty buffer.**

| # | File state | Authoritative copy | Correct handling |
| --- | --- | --- | --- |
| P1 | Closed everywhere | Disk | Atomic disk write (tmp + rename). The existing watcher reindexes naturally; VS Code never sees a dirty doc. |
| P2 | Open, clean (TextDocument or Flow webview) | Disk | Same as P1: disk write; VS Code auto-reverts clean TextDocuments on external change and `MarkdownEditorProvider`'s `onDidChangeTextDocument` subscription syncs the webview. The LM write tools (`writeTools.ts:417`) already rely on exactly this seam. |
| P3 | Open, dirty (user's unsaved edits) | In-memory buffer | Rebuild the edit from the buffer's current text (the heading guard already does this), apply into the buffer (`WorkspaceEdit` for a TextDocument, `DocumentSync` message for the webview), leave dirty — the user's save persists both. Never touch disk. |
| P4 | Dirty in two editors at once with divergent buffers | Ambiguous | Skip, log, leave to the broken-links panel. Never guess under conflict. |

What this replaces: today every file is fixed the same way (one `WorkspaceEdit`,
closed files left dirty) — which is hole 2. It also replaces "lock the editor":
a hard lock is unnecessary because the matrix makes the apply race-free; only
saves to files being edited in-memory are serialized (existing `DocumentSync`
edit queue).

Trade-off recorded: closed-file fixes are no longer on VS Code's undo stack
(disk writes are not undoable). Compensation: every fix is logged to the Flow
output channel, and vaults are the git-synced context Flow already targets.
Durability beats a fragile cross-file undo.

## Deletes — placeholder vs report

Owner floated two options: replace deleted links with a `[[DELETED]]`
placeholder, or warn and let the user fix via CLI/AI agent. Recommended: the
second.

- A `[[DELETED]]` wikilink is itself unresolved, so the graph would flag it as
  a *new* broken link — trading one broken-link class for another while
  mutating user content without consent.
- A delete without a reappear may be a correlation miss (the file was actually
  renamed-and-edited); a placeholder would be actively wrong there.
- Flow already has the right sinks: the broken-links panel with fix candidates,
  the CLI (`flow vault` tooling), and LM `writeTools` link-replace with dry-run.
  Phase 4 of the plan makes external deletes reliably *reported* (deduped,
  folder-aware) and leaves content surgery to those tools.

## Verdict on "build from the ground up"

Not needed. The repair engine, plan builder, ignore list, DB primitives and
watcher coordination are all right. What is missing is a **detection layer** in
front of the engine: watcher delete+create correlation into moves, deterministic
auto-apply instead of transient prompts, and the apply matrix above. Spec 202
specifies exactly that layer.
