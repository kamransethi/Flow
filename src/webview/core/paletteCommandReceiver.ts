/**
 * Runs editor commands chosen from the VS Code Command Palette. The host sends
 * the registry id; the registry decides whether it applies to the selection.
 */

import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import {
  EDITOR_COMMAND_IDS,
  getEditorCommand,
  runEditorCommand,
  type EditorCommandId,
} from "./editorCommands";
import { onHostMessage } from "./hostMessageRouter";

onHostMessage(MessageType.RUN_EDITOR_COMMAND, (message, ctx) => {
  const editor = ctx.getEditor();
  const id = EDITOR_COMMAND_IDS.find(
    (known): known is EditorCommandId => known === message.id,
  );
  const command = id ? getEditorCommand(id) : undefined;
  if (!editor || !command) {
    postTypedMessage(MessageType.SHOW_STATUS, {
      message: "That command isn't available in this editor.",
    });
    return;
  }

  // The palette takes focus from the webview; commands act on the selection.
  editor.commands.focus();

  if (command.isEnabled && !command.isEnabled(editor)) {
    postTypedMessage(MessageType.SHOW_STATUS, {
      message: `${command.label} isn't available at the cursor.`,
    });
    return;
  }

  runEditorCommand(command.id, editor);
});
