/**
 * Converts an `EditorShortcut` into a ProseMirror keymap key. The bindings
 * themselves are generated in `commandKeymaps.ts`.
 */

import type { EditorShortcut } from "../../shared/editorCommandMeta";

/** `{ mod, key: "D" }` → `Mod-d`; `{ shift, alt, key: "ArrowUp" }` → `Shift-Alt-ArrowUp`. */
export function shortcutToKeymapKey(shortcut: EditorShortcut): string {
  const parts: string[] = [];
  if (shortcut.mod) parts.push("Mod");
  if (shortcut.shift) parts.push("Shift");
  if (shortcut.alt) parts.push("Alt");
  parts.push(
    shortcut.key.length === 1 ? shortcut.key.toLowerCase() : shortcut.key,
  );
  return parts.join("-");
}
