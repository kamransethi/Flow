/**
 * CREATE_OPENFLOW_CANVAS (spec 251): the editor's `ofk.canvas` command asks the
 * host to prompt for a name, create `<name>.openflow.json` beside the note
 * carried in the message, reply with the note-relative path, then open the
 * canvas editor. Cancel/untitled create and reply nothing.
 */
import * as path from "path";
import * as vscode from "vscode";
import { logWarn } from "../../core/logger";
import { postToWebview } from "../../core/postToWebview";
import { showWarningWithActions } from "../../features/notifications";
import { MessageType } from "../../shared/messageTypes";
import type { HostPlugin } from "../hostPlugin";
import type { HandlerContext, RoutedMessage } from "../messageRouter";
import {
  OPENFLOW_CANVAS_VIEW_TYPE,
  createOpenflowCanvasBesideNote,
} from "../openflowCanvasProvider";
import { ofkLinkedCanvasSessions } from "../ofkFenceCanvas";

const SAVE_FIRST = "Save this note before creating an OpenFlowKit canvas.";

export async function handleCreateOpenflowCanvas(
  message: RoutedMessage<typeof MessageType.CREATE_OPENFLOW_CANVAS>,
  ctx: HandlerContext,
): Promise<void> {
  const requestId =
    typeof message.requestId === "string" ? message.requestId : "";
  if (!requestId) return;
  const notePath =
    typeof message.documentPath === "string" ? message.documentPath.trim() : "";
  const noteUri = ctx.document.uri;
  if (
    noteUri.scheme !== "file" ||
    !noteUri.fsPath ||
    !notePath ||
    !path.isAbsolute(notePath)
  ) {
    void showWarningWithActions(SAVE_FIRST);
    return;
  }
  if (path.resolve(notePath) !== path.resolve(noteUri.fsPath)) {
    logWarn(
      "[Flow][OpenFlowCanvas]",
      "Ignored create request: documentPath does not match the open note",
    );
    void showWarningWithActions(
      "The note changed before the OpenFlowKit canvas could be created. Try again.",
    );
    return;
  }
  try {
    const created = await createOpenflowCanvasBesideNote(noteUri);
    if (!created) return;
    ofkLinkedCanvasSessions.set(created.target, noteUri);
    await postToWebview(ctx.webview, MessageType.OPENFLOW_CANVAS_CREATED, {
      requestId,
      relativePath: created.relativePath,
      name: created.name,
    });
    await vscode.commands.executeCommand(
      "vscode.openWith",
      created.target,
      OPENFLOW_CANVAS_VIEW_TYPE,
      { viewColumn: vscode.ViewColumn.Beside },
    );
  } catch (error) {
    logWarn(
      "[Flow][OpenFlowCanvas]",
      `Failed to create canvas: ${error instanceof Error ? error.message : String(error)}`,
    );
    void showWarningWithActions("Could not create the OpenFlowKit canvas.");
  }
}

export const plugin: HostPlugin = {
  register(router) {
    router.register(
      MessageType.CREATE_OPENFLOW_CANVAS,
      handleCreateOpenflowCanvas,
    );
  },
};
