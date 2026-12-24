/**
 * Author: Flux Software
 *
 * Text context menu for the WYSIWYG markdown editor.
 * Shows on right-click outside of tables. Spelling, clipboard actions, Format
 * and Turn into, Link and Emoji, Block properties in a code block or callout,
 * Ask AI while text AI is on, then Delete.
 *
 * @module contextMenu
 */

import { linkEditLabel } from "../toolbar/toolbarCommands";
import type { Editor } from "@tiptap/core";
import {
  commandMenuEntry,
  formatSubmenu,
  openContextMenu,
  turnIntoSubmenu,
  type ContextMenuEntry,
  type ContextMenuHandle,
} from "../core/uiDomContextMenu";
import { clipboardEntries } from "../core/contextMenuClipboard";
import { getEditorCommand } from "../core/editorCommands";
import {
  askAiEntry,
  deleteSelectionEntry,
  markdownClipboardEntries,
  spellCheckEntries,
  type SpellCheckContext,
} from "./contextMenuSections";

/**
 * Entries of the text menu for the editor's current selection (spec 124
 * US4.2): spelling suggestions when on a misspelled word, clipboard, Markdown
 * clipboard, Format and Turn into, Link and Emoji, Block properties in a code
 * block or callout, Ask AI while text AI is on, and Delete last.
 */
export function textMenuEntries(
  editor: Editor,
  point: { x: number; y: number },
  spell: SpellCheckContext | null,
): ContextMenuEntry[] {
  const turnInto = turnIntoSubmenu(editor);
  const askAi = askAiEntry(editor);
  const hasProperties =
    getEditorCommand("block.properties")?.isEnabled?.(editor) ?? false;
  return [
    ...spellCheckEntries(editor, spell),
    ...clipboardEntries(editor, {
      withSelectionGuard: true,
      withPasteWithoutFormatting: true,
    }),
    { type: "separator" },
    ...markdownClipboardEntries(editor),
    { type: "separator" },
    formatSubmenu(editor),
    ...(turnInto ? [turnInto] : []),
    { type: "separator" },
    { ...commandMenuEntry(editor, "link.edit"), label: linkEditLabel(editor) },
    ...(editor.isActive("link")
      ? [{ ...commandMenuEntry(editor, "link.remove"), danger: true }]
      : []),
    commandMenuEntry(editor, "emoji.insert", { args: { anchor: point } }),
    ...(hasProperties ? [commandMenuEntry(editor, "block.properties")] : []),
    { type: "separator" },
    ...(askAi ? [askAi] : []),
    deleteSelectionEntry(editor, { withSelectionGuard: true }),
  ];
}

export function createContextMenu(editor: Editor) {
  let spell: SpellCheckContext | null = null;
  let open: ContextMenuHandle | null = null;

  const hide = () => {
    open?.close();
    open = null;
  };

  return {
    show(x: number, y: number) {
      hide();
      open = openContextMenu(
        { x, y },
        textMenuEntries(editor, { x, y }, spell),
        {
          label: "Text context menu",
          restoreFocus: () => editor.view.focus(),
          origin: editor.view.dom,
        },
      );
    },
    hide,
    destroy: hide,
    updateSpellContext(ctx: SpellCheckContext | null) {
      spell = ctx;
    },
  };
}

import { registerEditorFeature } from "../core/featureRegistry";

registerEditorFeature("contextMenu", {
  onInit(editor, ctx) {
    const ctrl = createContextMenu(editor);
    ctx.setState({ ui: { textContextMenuCtrl: ctrl } });
    return () => ctrl.destroy?.();
  },
});
