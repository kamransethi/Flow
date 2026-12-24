/**
 * Keyboard shortcuts for every `EditorCommand` that declares a `shortcut`
 * (ADR 0013). The key comes from `EDITOR_COMMAND_META`, so the binding and the
 * per-OS label shown on every surface cannot drift.
 *
 * Runs above the default priority so each key reaches its command; the clash
 * test proves that a key a TipTap extension also binds (bold, undo, ...) maps
 * to the same action.
 */

import { Extension } from "@tiptap/core";
import type { Editor } from "@tiptap/core";
import {
  EDITOR_COMMAND_META,
  type EditorCommandId,
  type EditorCommandMeta,
} from "../../shared/editorCommandMeta";
import { getEditorCommand, runEditorCommand } from "../core/editorCommands";
import type { TipTapPlugin } from "../core/tipTapPlugin";
import { shortcutToKeymapKey } from "./blockKeymaps";

function runIfEnabled(editor: Editor, id: EditorCommandId): boolean {
  const command = getEditorCommand(id);
  if (!command || command.isEnabled?.(editor) === false) {
    return false;
  }
  runEditorCommand(id, editor);
  return true;
}

/** Command ids per keymap key, in metadata order (first enabled one wins). */
function idsByKey(): Map<string, EditorCommandId[]> {
  const byKey = new Map<string, EditorCommandId[]>();
  for (const meta of EDITOR_COMMAND_META as readonly EditorCommandMeta[]) {
    if (!meta.shortcut) continue;
    const key = shortcutToKeymapKey(meta.shortcut);
    byKey.set(key, [...(byKey.get(key) ?? []), meta.id as EditorCommandId]);
  }
  return byKey;
}

export const CommandKeymaps = Extension.create({
  name: "commandKeymaps",
  priority: 200,

  addKeyboardShortcuts() {
    const bindings: Record<string, () => boolean> = {};
    for (const [key, ids] of idsByKey()) {
      bindings[key] = () => ids.some((id) => runIfEnabled(this.editor, id));
    }
    return bindings;
  },
});

export const plugin: TipTapPlugin = {
  name: "commandKeymaps",
  build(_ctx) {
    return CommandKeymaps;
  },
};
