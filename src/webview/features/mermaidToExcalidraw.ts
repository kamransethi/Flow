/**
 * "Convert to Excalidraw Drawing" — spec 104.
 *
 * One-way conversion of a ```mermaid block into a fully editable Excalidraw
 * drawing, via @excalidraw/mermaid-to-excalidraw. The original Mermaid
 * source is backed up as a `.mmd` file next to the document before the
 * mermaid node is replaced.
 *
 * The actual conversion (parseMermaidToExcalidraw) runs inside the drawing
 * panel webview, not here — see ExcalidrawApp.tsx's doc comment on why that
 * matters (this webview shares a single global `mermaid` instance across
 * every ```mermaid block; @excalidraw/mermaid-to-excalidraw needs its own).
 * This module just opens that panel with the Mermaid source, waits for the
 * resulting EXCALIDRAW_SAVED, then does the backup + node replacement.
 */
import type { Editor } from "@tiptap/core";
import { emitExtensionEvent } from "../core/extensionEventBus";
import { MessageType } from "../../shared/messageTypes";
import { excalidrawRenderer } from "../extensions/contentRenderers/excalidrawRenderer";
import { DialogSystem } from "../core/dialogSystem";

function buildBackupFilename(): string {
  const fsPath = window.__editorDocumentFsPath;
  const docName = fsPath
    ? (fsPath.split(/[/\\]/).pop() ?? "document").replace(/\.md$/i, "")
    : "document";
  // Timestamp suffix (rather than a sequential index) avoids needing to
  // query the workspace for existing "-mermaid-N.mmd" files just to pick
  // the next number — simpler, and collision-free without a round trip.
  return `${docName}-mermaid-${Date.now()}.mmd`;
}

async function showConvertConfirmDialog(): Promise<boolean> {
  const handle = DialogSystem.openForm({
    title: "Convert diagram to Excalidraw drawing",
    size: "sm",
    body:
      "This permanently converts this Mermaid diagram into a fully editable Excalidraw drawing. " +
      "The original Mermaid source is backed up as a .mmd file next to this document first. " +
      "This is a one-way conversion.",
    primary: "Convert to drawing",
  });
  const confirmBtn = handle.dialog.querySelector<HTMLButtonElement>(
    'button[type="submit"]',
  );
  if (confirmBtn) confirmBtn.id = "mermaid-convert-confirm-btn";
  return (await handle.result) !== null;
}

// Only one conversion listener can be active at a time — opening a second
// drawing panel while a conversion panel is already open isn't a flow this
// editor supports, so superseding the old listener on a new attempt is safe.
let activeListenerCleanup: (() => void) | null = null;

/**
 * Prompts for confirmation, then opens the drawing panel to run the Mermaid
 * → Excalidraw conversion. `getPos` must return the mermaid node's current
 * position when called (a TipTap NodeView's `getPos`), since positions can
 * shift while the panel is open.
 */
export function convertMermaidToExcalidraw(
  editor: Editor,
  getPos: () => number | undefined,
  mermaidSource: string,
): void {
  showConvertConfirmDialog().then((confirmed) => {
    if (!confirmed) return;

    activeListenerCleanup?.();

    const requestId = `mermaid-convert-${Math.random().toString(36).slice(2, 10)}`;

    const onMessage = (event: MessageEvent) => {
      const msg = event.data as Record<string, unknown>;
      if (
        !msg?.type ||
        msg.type !== MessageType.EXCALIDRAW_SAVED ||
        msg.requestId !== requestId
      ) {
        return;
      }
      cleanup();

      const pos = getPos();
      if (typeof pos !== "number") return;
      const nodeAt = editor.state.doc.nodeAt(pos);
      if (!nodeAt || nodeAt.type.name !== "mermaid") {
        console.warn(
          "[Flow] Mermaid→Excalidraw: the block moved or changed before the drawing was saved; leaving it as Mermaid.",
        );
        return;
      }

      // Fire-and-forget: the .mmd is an archive of the original source, not
      // a file any node links to, so nothing claims the LINKED_FILE_CREATED
      // this requestId comes back on.
      emitExtensionEvent("linkedContent:createFile", {
        docPath: "",
        filename: buildBackupFilename(),
        content: mermaidSource,
        format: "mermaid",
        requestId: `${requestId}-backup`,
      });

      const newContent = excalidrawRenderer.extractSavedContent(msg);
      const { state, dispatch } = editor.view;
      const newNode = state.schema.nodes.linkedContent.create(
        { format: "drawing", mode: "inline", filePath: null, name: null },
        newContent ? state.schema.text(newContent) : undefined,
      );
      dispatch(state.tr.replaceWith(pos, pos + nodeAt.nodeSize, newNode));
    };

    function cleanup() {
      window.removeEventListener("message", onMessage);
      activeListenerCleanup = null;
    }

    activeListenerCleanup = cleanup;
    window.addEventListener("message", onMessage);

    emitExtensionEvent("diagram:open-excalidraw", {
      requestId,
      snapshot: "",
      mermaidSource,
    });
  });
}
