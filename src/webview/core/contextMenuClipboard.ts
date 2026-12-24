/**
 * Cut, Copy and Paste entries shared by the text, table and image context
 * menus.
 */

import type { Editor } from "@tiptap/core";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import { parsePastedPathList } from "../../shared/pastedPaths";
import { insertPastedPathLinks } from "../utils/pastedFileLinks";
import { formatShortcut } from "./editorCommands";
import type { ContextMenuEntry } from "./uiDomContextMenu";

export const NO_SELECTION_REASON = "Select some text first";

/** How long Paste waits for the host to answer CLIPBOARD_READ. */
const CLIPBOARD_READ_TIMEOUT_MS = 5000;

let nextClipboardRequestId = 0;

/**
 * Context-menu Paste. `document.execCommand("paste")` is a no-op in a webview,
 * so the host reads the clipboard (`vscode.env.clipboard`) and replies with
 * its text, which is inserted as plain text over the selection.
 */
function pasteFromHostClipboard(editor: Editor): void {
  const requestId = `clipboard-${++nextClipboardRequestId}`;

  function finish(): void {
    window.removeEventListener("message", onReply);
    clearTimeout(timer);
  }

  function onReply(event: MessageEvent): void {
    const msg = event.data as
      { type?: string; text?: unknown; requestId?: unknown } | undefined;
    if (msg?.type !== MessageType.CLIPBOARD_TEXT) return;
    if (msg.requestId !== undefined && msg.requestId !== requestId) return;
    finish();
    if (typeof msg.text === "string" && msg.text.length > 0) {
      const text = msg.text;
      // Plain text, so "<b>" stays literal (insertContent would parse HTML).
      const insertPlain = (): void => {
        editor
          .chain()
          .focus()
          .command(({ tr }) => {
            tr.insertText(text);
            return true;
          })
          .run();
      };
      // "Copy Path" / "Copy Relative Path" text becomes a link, like Cmd+V.
      const paths = editor.isActive("codeBlock")
        ? null
        : parsePastedPathList(text);
      if (paths) {
        void insertPastedPathLinks(editor, paths).then((inserted) => {
          if (!inserted) insertPlain();
        });
      } else {
        insertPlain();
      }
    }
  }

  window.addEventListener("message", onReply);
  const timer = setTimeout(() => {
    finish();
    postTypedMessage(MessageType.SHOW_ERROR, {
      message: "Could not read the clipboard.",
    });
  }, CLIPBOARD_READ_TIMEOUT_MS);
  postTypedMessage(MessageType.CLIPBOARD_READ, { requestId });
}

export function hasTextSelection(editor: Editor): boolean {
  const { from, to } = editor.state.selection;
  return from !== to;
}

export interface ClipboardSectionOpts {
  /** Disables Cut and Copy while nothing is selected (text menu). */
  withSelectionGuard?: boolean;
  /** Adds "Paste without formatting" after Paste (text menu). */
  withPasteWithoutFormatting?: boolean;
}

/**
 * Cut, Copy, Paste and optionally Paste without formatting. The clipboard
 * actions are native, so they carry no registry id and spell their own labels;
 * their shortcut hints are still formatted per OS.
 */
export function clipboardEntries(
  editor: Editor,
  opts: ClipboardSectionOpts = {},
): ContextMenuEntry[] {
  const guarded = !!opts.withSelectionGuard && !hasTextSelection(editor);
  const guard = guarded
    ? { disabled: true, disabledReason: NO_SELECTION_REASON }
    : {};

  const entries: ContextMenuEntry[] = [
    {
      type: "item",
      id: "clipboard.cut",
      label: "Cut",
      icon: "screen-cut",
      shortcut: formatShortcut({ mod: true, key: "X" }),
      onSelect: () => document.execCommand("cut"),
      ...guard,
    },
    {
      type: "item",
      id: "clipboard.copy",
      label: "Copy",
      icon: "copy",
      shortcut: formatShortcut({ mod: true, key: "C" }),
      onSelect: () => document.execCommand("copy"),
      ...guard,
    },
    {
      type: "item",
      id: "clipboard.paste",
      label: "Paste",
      icon: "clippy",
      shortcut: formatShortcut({ mod: true, key: "V" }),
      onSelect: () => pasteFromHostClipboard(editor),
    },
  ];

  if (opts.withPasteWithoutFormatting) {
    entries.push({
      type: "item",
      id: "clipboard.pastePlain",
      label: "Paste without formatting",
      icon: "plain-text",
      shortcut: formatShortcut({ mod: true, shift: true, key: "V" }),
      onSelect: () => {
        navigator.clipboard
          .readText()
          .then((text) => {
            editor.chain().focus().insertContent(text).run();
          })
          .catch(() => {
            document.execCommand("paste");
          });
      },
    });
  }

  return entries;
}
