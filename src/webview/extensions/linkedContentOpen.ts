/**
 * Open a linked-content block's editor (spec 275): external files open their
 * Flow file editor; inline fences pass their fence origin to the block editor.
 */
import type { Editor } from "@tiptap/core";
import { emitExtensionEvent } from "../core/extensionEventBus";
import type { ContentRenderer } from "./contentRenderers/types";
import type { DiagramFenceOrigin } from "../../shared/diagramFenceOrigin";

export function openLinkedContentEditor(opts: {
  editor: Editor;
  getPos: () => number | undefined;
  renderer: ContentRenderer;
  format: string;
  mode: "inline" | "external";
  filePath: string | null;
  content: string;
}): { requestId: string; origin: DiagramFenceOrigin } | null {
  if (opts.mode === "external" && opts.filePath) {
    emitExtensionEvent("linkedContent:openFile", { path: opts.filePath });
    return null;
  }
  const requestId = `${opts.format}-${Math.random().toString(36).slice(2, 10)}`;
  const pos = opts.getPos();
  let index = 0;
  opts.editor.state.doc.descendants(
    (
      candidate: {
        type: { name: string };
        attrs: { format?: unknown; mode?: unknown };
      },
      at: number,
    ) => {
      if (typeof pos === "number" && at > pos) return false;
      if (
        candidate.type.name === "linkedContent" &&
        candidate.attrs.format === opts.format &&
        candidate.attrs.mode !== "external"
      ) {
        index++;
      }
      return true;
    },
  );
  const origin: DiagramFenceOrigin = {
    index: Math.max(1, index),
    body: opts.content,
  };
  opts.renderer.openEditor(
    opts.renderer.parseContent(opts.content || opts.renderer.stub),
    requestId,
    opts.filePath,
    origin,
  );
  return { requestId, origin };
}
