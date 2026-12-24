/**
 * Applies an edit from the diagram viewer's source pane (spec 215) back into
 * the note: replaces the text content of the nth block of that kind, so the
 * save path and undo history stay the editor's own.
 */
import type { Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import { onHostMessage } from "../core/hostMessageRouter";

export function applyDiagramSourceToDoc(
  editor: Editor,
  kind: string,
  index: number,
  source: string,
  expectedSource?: string,
): boolean {
  let seen = 0;
  let targetPos = -1;
  let targetNode: ProseMirrorNode | null = null;
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name !== kind) return true;
    seen++;
    if (seen === index) {
      targetPos = pos;
      targetNode = node;
      return false;
    }
    return true;
  });
  if (!targetNode || targetPos < 0) return false;
  const node = targetNode as ProseMirrorNode;
  // The note may have gained/lost diagrams since the viewer opened; never
  // overwrite a different block that now sits at this position.
  if (expectedSource !== undefined && node.textContent !== expectedSource) {
    return false;
  }
  const { state, view } = editor;
  const tr = state.tr;
  if (source) {
    tr.replaceWith(
      targetPos + 1,
      targetPos + 1 + node.content.size,
      state.schema.text(source),
    );
  } else {
    tr.delete(targetPos + 1, targetPos + 1 + node.content.size);
  }
  view.dispatch(tr);
  return true;
}

onHostMessage(MessageType.DIAGRAM_VIEWER_APPLY, (message, ctx) => {
  const editor = ctx.getEditor();
  const ok = editor
    ? applyDiagramSourceToDoc(
        editor,
        message.kind,
        message.index,
        message.source,
        message.expectedSource,
      )
    : false;
  postTypedMessage(MessageType.DIAGRAM_VIEWER_APPLY_RESULT, {
    kind: message.kind,
    index: message.index,
    ok,
  });
});
