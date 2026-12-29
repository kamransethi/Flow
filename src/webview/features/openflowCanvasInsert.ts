/**
 * `ofk.canvas` slash/block/palette command reply (spec 249): the host created
 * `<name>.openflow.json` beside the note; insert the standalone image-syntax
 * embed the openflow document renderer understands at the cursor.
 */
import type { Editor } from "@tiptap/core";
import { MessageType } from "../../shared/messageTypes";
import { openflowCanvasEmbedMarkdown } from "../../shared/ofkCanvasFile";
import { onExtensionEvent } from "../core/extensionEventBus";
import { onHostMessage } from "../core/hostMessageRouter";

const pending = new Set<string>();

onExtensionEvent("ofk:create-canvas", ({ requestId }) => {
  // A newer prompt supersedes earlier cancelled ones; keep only the latest id.
  pending.clear();
  pending.add(requestId);
});

export function insertOpenflowCanvasEmbed(
  editor: Editor,
  name: string,
  relativePath: string,
): void {
  const node = editor.state.schema.nodes.linkedContent?.create({
    format: "openflow",
    mode: "external",
    filePath: relativePath,
    name,
    linkStyle: "image",
  });
  const chain = editor.chain().focus();
  if (node) {
    chain.insertContent(node).run();
  } else {
    chain
      .insertContent(openflowCanvasEmbedMarkdown(name, relativePath), {
        contentType: "markdown",
      })
      .run();
  }
}

onHostMessage(MessageType.OPENFLOW_CANVAS_CREATED, (message, ctx) => {
  if (
    typeof message.requestId !== "string" ||
    !pending.delete(message.requestId)
  ) {
    return;
  }
  if (typeof message.relativePath !== "string" || !message.relativePath) return;
  const editor = ctx.getEditor();
  if (!editor) return;
  const name =
    typeof message.name === "string" && message.name.trim()
      ? message.name.trim()
      : "Canvas";
  insertOpenflowCanvasEmbed(editor, name, message.relativePath);
});
