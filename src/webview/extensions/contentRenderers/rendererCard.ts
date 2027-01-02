// src/webview/extensions/contentRenderers/rendererCard.ts
//
// Glue between a ContentRenderer's preview and the shared embed card
// (core/uiDomEmbedCard.ts). Every linked-content renderer (Drawing, BPMN,
// Spreadsheet) returns one of these cards from renderPreview(), so the three
// look and behave like the Mermaid block: same hover toolbar, same
// loading/empty/error states, same save-status badge.
//
// One rule for the save badge (UX review P-25): any embed whose data lives
// in a sidecar file shows the state of that file's pending write — Unsaved,
// Saving…, Saved, Save failed — driven by the external draft registry
// (core/pendingExternalWrites.ts) that already owns the write. Inline
// embeds are saved with the Markdown document and show no badge.

import { subscribeExternalDraft } from "../../core/pendingExternalWrites";
import { MessageType, postTypedMessage } from "../../../shared/messageTypes";
import { diagramFormatById } from "../../../shared/diagramFormats";
import { emitExtensionEvent } from "../../core/extensionEventBus";
import type { DiagramFormatId } from "../../../shared/diagramRegistry.generated";
import {
  createEmbedCard,
  type EmbedCardAction,
  type EmbedCardHandle,
  type EmbedCardOptions,
  type EmbedType,
} from "../../core/uiDomEmbedCard";
import { copyToClipboard } from "../../utils/clipboardUtils";
import { embedExportName, saveEmbedFileAction } from "../../core/embedExport";
import type { ExternalRenderContext } from "./types";

/** One wording for the embed toolbar's open-editor tooltip on every renderer. */
export function openEditorLabel(editor = "editor"): string {
  return `Open in ${editor}`;
}

export interface RendererCardViewer {
  kind: DiagramFormatId;
  /** 1-based position of this block among the note's linked blocks. */
  index: number;
  /** Linked file path relative to the note; absent for inline fences. */
  filePath?: string | null;
  /** Toolbar label for opening the linked file's editor in the viewer tab. */
  editorLabel: string;
  /** Latest rendered SVG, or null while loading / on error. */
  getSvg: () => string | null;
}

export interface RendererCardOptions {
  type: EmbedType;
  label: string;
  /** Tooltip / accessible name of the Open editor button. */
  openEditorLabel: string;
  context?: ExternalRenderContext;
  copy?: EmbedCardOptions["copy"];
  exportActions?: () => readonly EmbedCardAction[];
  moreActions?: () => readonly EmbedCardAction[];
  extraClass?: string;
  /** Adds "Open in diagram viewer" and double-click-to-viewer for diagrams. */
  viewer?: RendererCardViewer;
}

/**
 * Ask the hosting block to open its editor. The container passes
 * `context.openEditor` when it supports it; otherwise the request goes
 * through the container's existing double-click-to-edit entry point, which
 * owns the request id the editor's *_SAVED reply is matched against.
 */
export function requestOpenEditor(
  from: HTMLElement,
  context?: ExternalRenderContext,
): void {
  if (context?.openEditor) {
    context.openEditor();
    return;
  }
  const event = new MouseEvent("dblclick", { bubbles: true }) as MouseEvent & {
    flowOpenEditor?: boolean;
  };
  event.flowOpenEditor = true;
  from.dispatchEvent(event);
}

/** Mirrors a linked file's pending-write state onto the card's badge. */
export function bindDraftStatus(card: EmbedCardHandle, draftId: string): void {
  let active = false;
  const off = subscribeExternalDraft(draftId, (draft) => {
    switch (draft.state) {
      case "dirty":
        active = true;
        card.setSaveStatus("unsaved");
        break;
      case "saving":
        active = true;
        card.setSaveStatus("saving");
        break;
      case "error":
        active = true;
        card.setSaveStatus(
          "error",
          draft.message ?? "Could not save the linked file.",
        );
        break;
      case "conflict":
        active = true;
        card.setSaveStatus(
          "error",
          draft.message ?? "The linked file changed on disk.",
        );
        break;
      case "clean":
        card.setSaveStatus(active ? "saved" : "none");
        active = false;
        break;
    }
  });
  card.onDestroy(off);
}

export function createRendererCard(opts: RendererCardOptions): EmbedCardHandle {
  const own = opts.moreActions;
  const container = opts.context?.moreActions;
  const moreActions =
    own || container
      ? () => [...(own?.() ?? []), ...(container?.() ?? [])]
      : undefined;
  const viewer = opts.viewer;
  const openViewer = (): boolean => {
    const svg = viewer?.getSvg();
    if (!viewer) return false;
    if (viewer.filePath) {
      const format = diagramFormatById(viewer.kind);
      if (format?.interaction === "text") {
        postTypedMessage(MessageType.OPEN_FILE_LINK, {
          path: viewer.filePath,
        });
        return true;
      }
    }
    if (!svg) return false;
    emitExtensionEvent("diagram:open-viewer", {
      kind: viewer.kind,
      index: viewer.index,
      svg,
      ...(viewer.filePath ? { filePath: viewer.filePath } : {}),
      editorLabel: viewer.editorLabel,
    });
    return true;
  };
  const card = createEmbedCard({
    type: opts.type,
    label: opts.label,
    extraClass: opts.extraClass,
    ...(viewer
      ? {
          actions: () => [
            {
              id: "open-viewer",
              label: openEditorLabel("diagram viewer"),
              icon: "screen-full",
              disabled: !viewer.getSvg(),
              disabledReason: "There is no preview to open yet",
              onSelect: () => {
                openViewer();
              },
            },
          ],
        }
      : {}),
    openEditor: {
      label: opts.openEditorLabel,
      icon: "edit",
      onSelect: () => requestOpenEditor(card.root, opts.context),
    },
    copy: opts.copy,
    exportActions: opts.exportActions,
    moreActions,
  });
  if (viewer) {
    const onDblClick = (e: MouseEvent) => {
      // requestOpenEditor's synthetic dblclick asks for the editor, not the viewer.
      if ((e as MouseEvent & { flowOpenEditor?: boolean }).flowOpenEditor)
        return;
      if (openViewer()) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    card.root.addEventListener("dblclick", onDblClick);
    card.onDestroy(() => card.root.removeEventListener("dblclick", onDblClick));
  }
  if (opts.context?.draftId) bindDraftStatus(card, opts.context.draftId);
  return card;
}

/** Export ▾ "Save as SVG…" for a diagram's cached preview. */
export function saveSvgAction(
  svg: string | null,
  filePath: string | null | undefined,
  context: ExternalRenderContext | undefined,
  fallbackName: string,
): EmbedCardAction {
  return saveEmbedFileAction({
    format: "svg",
    data: svg,
    name: context?.exportName ?? embedExportName(filePath, fallbackName),
    disabledReason: "There is no preview to export yet",
  });
}

/** Export entry shared by the diagram renderers: the preview SVG as text. */
export function copySvgAction(svg: string | null): EmbedCardAction {
  return {
    id: "copy-svg",
    label: "Copy as SVG",
    icon: "file-media",
    disabled: !svg,
    disabledReason: "There is no preview to export yet",
    onSelect: () => {
      if (svg) void copyToClipboard(svg);
    },
  };
}
