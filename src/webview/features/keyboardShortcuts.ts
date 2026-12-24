/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * Keyboard shortcut handler for the markdown editor webview.
 * Intercepts Cmd/Ctrl shortcuts that VS Code would otherwise steal.
 */

import type { Editor } from "@tiptap/core";
import { isSaveShortcut } from "../utils/shortcutKeys";
import {
  registerEditorCommand,
  runEditorCommand,
  type EditorCommandId,
} from "../core/editorCommands";
import "../core/builtinCommands";
import { devLog } from "../utils/devLog";
import { reachToolbars } from "../toolbar/rovingToolbar";
import { openBlockMenu } from "../core/blockMenu";
import { isReplaceShortcut, showSearchOverlay } from "./searchOverlay";

interface ShortcutBinding {
  id: EditorCommandId;
  matches(e: KeyboardEvent, isMod: boolean): boolean;
  needsSelection?: boolean;
  /** Only claim the key when the event comes from inside the editor. */
  editorOnly?: boolean;
}

// Mod+Shift+Alt+V uses Alt too, since Mod+Shift+V is "Paste without formatting".
const SHORTCUT_BINDINGS: ShortcutBinding[] = [
  {
    id: "link.edit",
    editorOnly: true,
    matches: (e, isMod) => isMod && e.key === "k",
  },
  { id: "search.open", matches: (e, isMod) => isMod && e.key === "f" },
  {
    id: "markdown.copy",
    needsSelection: true,
    matches: (e, isMod) =>
      isMod && e.shiftKey && !e.altKey && e.key.toLowerCase() === "c",
  },
  {
    id: "markdown.paste",
    matches: (e, isMod) =>
      isMod && e.shiftKey && e.altKey && e.key.toLowerCase() === "v",
  },
];

/** Open popups that own Escape (menus, popovers, the slash menu). */
const OPEN_POPUP_SELECTOR =
  '[role="menu"], .ui-popover, .ui-block-menu, .slash-command-menu';

function isInsideEditor(editor: Editor | null, target: EventTarget | null) {
  return !!editor && target instanceof Node && editor.view.dom.contains(target);
}

/** The grip anchor for a keyboard-opened block menu: the caret block's top-left. */
function caretBlockAnchor(editor: Editor): DOMRect {
  const { $from } = editor.state.selection;
  const dom =
    $from.depth > 0 ? editor.view.nodeDOM($from.before(1)) : editor.view.dom;
  const rect = (
    dom instanceof Element ? dom : editor.view.dom
  ).getBoundingClientRect();
  return new DOMRect(rect.left, rect.top, 0, Math.min(rect.height, 24));
}

/** Mod+. : open the handle menu for the block holding the caret. */
function openCaretBlockMenu(editor: Editor): void {
  openBlockMenu({
    editor,
    anchor: caretBlockAnchor(editor),
    surface: "blockHandle",
    onClose: () => {
      const active = document.activeElement;
      if (!editor.isDestroyed && (!active || active === document.body)) {
        editor.commands.focus();
      }
    },
  });
}

function isTextField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target.isContentEditable
  );
}

function isPopupOpen(): boolean {
  return Array.from(document.querySelectorAll(OPEN_POPUP_SELECTOR)).some(
    (el) => !el.closest("[hidden]"),
  );
}

export interface KeyboardDeps {
  getEditor: () => Editor | null;
  immediateUpdate: () => void;
}

/**
 * Create and register the keydown handler for editor keyboard shortcuts.
 *
 * @returns The handler function (caller is responsible for adding/removing the listener).
 */
export function createKeydownHandler(
  deps: KeyboardDeps,
): (e: KeyboardEvent) => void {
  const { getEditor, immediateUpdate } = deps;

  return (e: KeyboardEvent) => {
    const editor = getEditor();
    const isMod = e.metaKey || e.ctrlKey; // Cmd on Mac, Ctrl on Windows/Linux

    // Save works everywhere, including dialogs and the find bar.
    if (isSaveShortcut(e)) {
      e.preventDefault();
      e.stopPropagation();
      immediateUpdate();
      return;
    }

    const inEditor = isInsideEditor(editor, e.target);

    // Leave keys typed into other fields (dialogs, find bar) to those fields.
    if (!inEditor && isTextField(e.target)) {
      return;
    }

    // Alt+F10: reach the selection bar and the main toolbar by keyboard.
    if (
      e.key === "F10" &&
      e.altKey &&
      !e.shiftKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      editor
    ) {
      if (reachToolbars(editor, e.target)) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }

    // Mod+. : block menu for the block at the caret.
    if (
      e.key === "." &&
      isMod &&
      !e.shiftKey &&
      !e.altKey &&
      inEditor &&
      editor
    ) {
      e.preventDefault();
      e.stopPropagation();
      openCaretBlockMenu(editor);
      return;
    }

    // ESC key - dismiss floating selection toolbar by collapsing selection,
    // unless a popup/menu owns Escape or someone already handled it.
    if (e.key === "Escape") {
      if (
        editor &&
        inEditor &&
        !e.defaultPrevented &&
        !editor.state.selection.empty &&
        !isPopupOpen()
      ) {
        const { to } = editor.state.selection;
        editor.chain().setTextSelection(to).run();
      }
      return;
    }

    // Log ALL modifier key presses for debugging
    if (isMod) {
      devLog(
        `[Flow] Key pressed: ${e.key}, metaKey: ${e.metaKey}, ctrlKey: ${e.ctrlKey}`,
      );
    }

    // Prevent VS Code from handling markdown formatting shortcuts
    // TipTap will handle these natively
    const formattingShortcuts = [
      "b", // Bold
      "i", // Italic
      "u", // Underline (some editors)
    ];

    if (isMod && formattingShortcuts.includes(e.key.toLowerCase())) {
      e.stopPropagation(); // Stop event from reaching VS Code
      devLog(`[Flow] Intercepted Cmd+${e.key.toUpperCase()} for editor`);
      // TipTap will handle the formatting
      return;
    }

    // Replace: ⌥⌘F on macOS, Ctrl+H elsewhere (as in VS Code).
    if (isReplaceShortcut(e)) {
      e.preventDefault();
      e.stopPropagation();
      if (editor) {
        showSearchOverlay(editor, { replace: true });
      }
      return;
    }

    for (const binding of SHORTCUT_BINDINGS) {
      if (!binding.matches(e, isMod)) {
        continue;
      }

      // Link editing only claims ⌘K from inside the editor.
      if (binding.editorOnly && !inEditor) {
        return;
      }

      // Copy only claims the key when there is a selection to copy.
      if (binding.needsSelection && (!editor || editor.state.selection.empty)) {
        return;
      }

      // The editor's CommandKeymaps (same metadata) already ran it: keep the
      // key from VS Code but do not run the command a second time.
      if (e.defaultPrevented) {
        e.stopPropagation();
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      if (editor) {
        runEditorCommand(binding.id, editor);
      }
      return;
    }
  };
}

import { registerEditorFeature } from "../core/featureRegistry";

registerEditorCommand({
  id: "search.open",
  run: (editor) => showSearchOverlay(editor),
});

registerEditorFeature("keyboardShortcuts", {
  onInit(_editor, ctx) {
    const handler = createKeydownHandler({
      getEditor: ctx.getEditor,
      immediateUpdate: ctx.immediateUpdate,
    });
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  },
});
