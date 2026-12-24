/**
 * Shared context menu sections.
 *
 * Each function returns the entries of one logical group; callers compose them
 * with separators and open the result through `openContextMenu`.
 *
 * @module contextMenuSections
 */

import type { Editor } from "@tiptap/core";
import {
  hasTextSelection,
  NO_SELECTION_REASON,
} from "../core/contextMenuClipboard";
import {
  commandMenuEntry,
  type ContextMenuEntry,
  type SubmenuEntry,
} from "../core/uiDomContextMenu";
import type { SpellCheckContext } from "../core/controllerTypes";
import { selectionAskAiSubmenu } from "../core/askAiEntries";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import { triggerImmediateSpellCheck } from "../extensions/spellCheck";

export type { SpellCheckContext };

const MAX_SPELL_SUGGESTIONS = 5;

/** Copy as Markdown and Paste as Markdown, rendered from the registry. */
export function markdownClipboardEntries(editor: Editor): ContextMenuEntry[] {
  return [
    commandMenuEntry(editor, "markdown.copy", {
      disabledReason: NO_SELECTION_REASON,
    }),
    commandMenuEntry(editor, "markdown.paste"),
  ];
}

/** Delete the selection; disabled while nothing is selected when guarded. */
export function deleteSelectionEntry(
  editor: Editor,
  opts: { withSelectionGuard?: boolean } = {},
): ContextMenuEntry {
  const disabled = !!opts.withSelectionGuard && !hasTextSelection(editor);
  return {
    type: "item",
    id: "selection.delete",
    label: "Delete selection",
    icon: "trash",
    danger: true,
    disabled,
    disabledReason: disabled ? NO_SELECTION_REASON : undefined,
    onSelect: () => editor.chain().focus().deleteSelection().run(),
  };
}

/**
 * The one "Ask AI" entry: the registry command's label and icon, opening a
 * submenu with a custom instruction and the saved or built-in prompts. The
 * entry is disabled while no text is selected, and null while text AI is off.
 * The prompts come from the shared Ask AI builder.
 */
export function askAiEntry(editor: Editor): SubmenuEntry | null {
  return selectionAskAiSubmenu(editor);
}

/**
 * Up to five suggestions, Ignore all and Add to dictionary for a right-clicked
 * misspelled word, closed by a separator so it can lead a menu. Empty when no
 * word is under the pointer.
 */
export function spellCheckEntries(
  editor: Editor,
  ctx: SpellCheckContext | null,
): ContextMenuEntry[] {
  if (!ctx) return [];

  const suggestions = ctx.suggestions.slice(0, MAX_SPELL_SUGGESTIONS);
  const entries: ContextMenuEntry[] = [];

  for (const suggestion of suggestions) {
    entries.push({
      type: "item",
      label: suggestion,
      icon: "replace",
      onSelect: () => {
        editor
          .chain()
          .focus()
          .insertContentAt({ from: ctx.from, to: ctx.to }, suggestion)
          .run();
      },
    });
  }
  if (suggestions.length > 0) entries.push({ type: "separator" });

  entries.push(
    {
      type: "item",
      label: "Ignore all",
      icon: "eye-closed",
      onSelect: () => {
        postTypedMessage(MessageType.SPELL_CHECK_IGNORE_WORD, {
          word: ctx.word,
        });
        triggerImmediateSpellCheck();
      },
    },
    {
      type: "item",
      label: "Add to dictionary",
      icon: "book",
      onSelect: () => {
        postTypedMessage(MessageType.SPELL_CHECK_ADD_WORD, { word: ctx.word });
        triggerImmediateSpellCheck();
      },
    },
    { type: "separator" },
  );
  return entries;
}
