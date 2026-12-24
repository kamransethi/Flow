import type { Editor } from "@tiptap/core";
import { escapeHtml } from "../utils/escapeHtml";
import { MessageType } from "../../shared/messageTypes";
import { extractDroppedFilePath } from "../utils/dropPath";
import { devLog } from "../utils/devLog";

interface VsCodeApi {
  postMessage: (message: unknown) => void;
}

export const extractPathFromDataTransfer = extractDroppedFilePath;

function insertFileLink(
  editor: Editor,
  relativePath: string,
  text: string,
  insertPosition?: number,
) {
  const linkHtml = `<a href="${escapeHtml(relativePath)}">${escapeHtml(text)}</a>`;
  if (typeof insertPosition === "number") {
    editor.chain().focus().insertContentAt(insertPosition, linkHtml).run();
    return;
  }

  editor.commands.insertContent(linkHtml);
}

export function setupFileLinkDrop(editor: Editor, vscodeApi: VsCodeApi): void {
  const editorElement = document.querySelector(".ProseMirror");
  if (!editorElement) {
    return;
  }

  const handleDrop = (event: Event) => {
    const dragEvent = event as DragEvent;
    const dt = dragEvent.dataTransfer;
    if (!dt) {
      return;
    }

    devLog("[fileLinkDrop] drop types:", Array.from(dt.types || []));
    const extracted = extractDroppedFilePath(dt);
    if (!extracted) {
      return;
    }

    dragEvent.preventDefault();
    dragEvent.stopPropagation();

    const insertPosition = editor.view.posAtCoords({
      left: dragEvent.clientX,
      top: dragEvent.clientY,
    })?.pos;
    vscodeApi.postMessage({
      type: MessageType.HANDLE_FILE_LINK_DROP,
      sourcePath: extracted.sourcePath,
      fileName: extracted.fileName,
      insertPosition,
    });
  };

  const messageHandler = (event: MessageEvent) => {
    const message = event.data;
    if (message.type !== MessageType.INSERT_FILE_LINK) {
      return;
    }

    insertFileLink(
      editor,
      message.relativePath,
      message.text,
      message.insertPosition,
    );
  };

  editorElement.addEventListener("drop", handleDrop);
  window.addEventListener("message", messageHandler);

  editor.on("destroy", () => {
    editorElement.removeEventListener("drop", handleDrop);
    window.removeEventListener("message", messageHandler);
  });
}

import { registerEditorFeature } from "../core/featureRegistry";

registerEditorFeature("fileLinkDrop", {
  onInit(editor, ctx) {
    setupFileLinkDrop(editor, ctx.vscode);
    // ProseMirror plugin auto-destroys with the editor; no explicit cleanup needed
  },
});
