/**
 * "Convert to drawing…" for OpenFlowKit diagrams (spec 168, FR-022).
 *
 * One-way: the host maps the laid-out view to Excalidraw JSON, the source is
 * backed up as `<doc>-ofk-<timestamp>.ofk` beside the document, and the ofk
 * node becomes a `drawing` block holding the scene (the same linkedContent
 * insertion mermaidToExcalidraw uses).
 */
import type { Editor } from "@tiptap/core";
import {
  emitExtensionEvent,
  onExtensionEvent,
} from "../core/extensionEventBus";
import { DialogSystem } from "../core/dialogSystem";
import { requestOfkDrawing } from "../extensions/ofkConvertClient";

export function buildOfkBackupFilename(): string {
  const fsPath = window.__editorDocumentFsPath;
  const docName = fsPath
    ? (fsPath.split(/[/\\]/).pop() ?? "document").replace(/\.md$/i, "")
    : "document";
  return `${docName}-ofk-${Date.now()}.ofk`;
}

function showNotice(title: string, message: string): void {
  DialogSystem.openForm({ title, mode: "info", size: "sm", body: message });
}

/**
 * Confirms, converts, backs up the source, and replaces the ofk node with a
 * drawing in one transaction. Nothing changes when the conversion fails.
 */
export async function convertOfkToDrawing(
  editor: Editor,
  getPos: () => number | undefined,
  source: string,
  view: string | null,
): Promise<boolean> {
  const confirmed = await DialogSystem.confirm({
    title: "Convert diagram to drawing",
    message:
      "This converts the OpenFlowKit diagram into an editable Excalidraw drawing. " +
      "The original source is backed up as an .ofk file next to this document first. " +
      "This is a one-way conversion.",
    confirmLabel: "Convert to drawing",
  });
  if (!confirmed) return false;

  const result = await requestOfkDrawing(source, view);
  if (!result.scene) {
    showNotice(
      "Cannot convert diagram",
      result.error ?? "This diagram cannot be converted to a drawing.",
    );
    return false;
  }

  const pos = getPos();
  if (typeof pos !== "number") return false;
  const { state, dispatch } = editor.view;
  const nodeAt = state.doc.nodeAt(pos);
  if (!nodeAt || nodeAt.type.name !== "ofk") return false;

  emitExtensionEvent("linkedContent:createFile", {
    docPath: "",
    filename: buildOfkBackupFilename(),
    content: source,
    format: "ofk",
    requestId: `ofk-backup-${Date.now()}`,
  });

  const drawing = state.schema.nodes.linkedContent.create(
    { format: "drawing", mode: "inline", filePath: null, name: null },
    state.schema.text(result.scene),
  );
  dispatch(state.tr.replaceWith(pos, pos + nodeAt.nodeSize, drawing));
  return true;
}

onExtensionEvent("ofk:convert-to-drawing", (d) => {
  void convertOfkToDrawing(d.editor, d.getPos, d.source, d.view);
});
