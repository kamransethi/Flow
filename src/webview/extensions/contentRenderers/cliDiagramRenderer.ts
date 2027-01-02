// src/webview/extensions/contentRenderers/cliDiagramRenderer.ts
// Linked CLI diagram files (`.d2`, `.dot`, `.gv`): `![Topology](media/net.d2)`
// renders its SVG through the registered CLI and the shared embed card, just
// like the ```d2 / ```dot fences owned by the cliDiagram node.
import { MessageType, postTypedMessage } from "../../../shared/messageTypes";
import {
  cliDiagramFormats,
  type DiagramFormatId,
  type GeneratedDiagramFormat,
} from "../../../shared/diagramFormats";
import { disposeEmbedCards, type EmbedType } from "../../core/uiDomEmbedCard";
import {
  mountCliDiagramSvg,
  openCliDiagramDocs,
  requestCliDiagramRender,
} from "../../shared/cliDiagramClient";
import { cliDiagramErrorModel } from "../../shared/cliDiagramInstall";
import { registerRenderer } from "./index";
import {
  copySvgAction,
  createRendererCard,
  openEditorLabel,
  requestOpenEditor,
  saveSvgAction,
} from "./rendererCard";
import type { ContentRenderer, ExternalRenderContext } from "./types";

function cliLinkedRenderer(format: GeneratedDiagramFormat): ContentRenderer {
  return {
    format: format.id,
    fileExtension: format.extensions[0] ?? `.${format.id}`,
    ...(format.extensions.length > 1
      ? { fileExtensions: format.extensions.slice(1) }
      : {}),
    label: `${format.label} diagram`,
    requiresExternal: true,
    fenceOwnedElsewhere: true,

    parseContent(raw: string): unknown {
      return raw || null;
    },

    renderPreview(
      content: unknown,
      filePath?: string | null,
      context?: ExternalRenderContext,
    ): HTMLElement {
      const source = typeof content === "string" ? content : "";
      let svg: string | null = null;
      const card = createRendererCard({
        type: format.id as EmbedType,
        label: `${format.label} diagram`,
        openEditorLabel: openEditorLabel(`${format.label} source`),
        context,
        viewer: {
          kind: format.id as DiagramFormatId,
          index: context?.diagramIndex ?? 1,
          filePath,
          editorLabel: openEditorLabel(`${format.label} source`),
          getSvg: () => svg,
        },
        copy: {
          label: `Copy ${format.label} source`,
          getText: () => (source.trim() ? source : null),
          disabledReason: "The diagram is empty",
        },
        exportActions: () => [
          copySvgAction(svg),
          saveSvgAction(svg, filePath, context, "diagram"),
        ],
      });
      const openEditor = () => requestOpenEditor(card.root, context);
      if (!source.trim()) {
        card.showEmpty({
          icon: "type-hierarchy",
          title: `Empty ${format.label} diagram`,
          description: `Add ${format.label} source to draw a diagram.`,
          action: { label: "Open editor", onClick: openEditor },
        });
        return card.root;
      }
      let destroyed = false;
      card.onDestroy(() => {
        destroyed = true;
      });
      const load = (recheck = false) => {
        card.showLoading(`Rendering ${format.label}\u2026`);
        void requestCliDiagramRender(format.id, source, { recheck }).then(
          (result) => {
            if (destroyed) return;
            if (!result.ok) {
              svg = null;
              card.showError({
                ...cliDiagramErrorModel(result.error, {
                  onOpenDocs: () => openCliDiagramDocs(format.id),
                  onCheckAgain: () => load(true),
                  onEditDiagram: openEditor,
                }),
              });
              card.refresh();
              return;
            }
            svg = result.svg;
            const holder = document.createElement("div");
            mountCliDiagramSvg(holder, svg);
            card.showPreview(holder);
            card.refresh();
          },
        );
      };
      load();
      return card.root;
    },

    disposePreview: disposeEmbedCards,

    openEditor(
      _content: unknown,
      _requestId: string,
      filePath?: string | null,
    ) {
      if (filePath) {
        postTypedMessage(MessageType.OPEN_FILE_LINK, { path: filePath });
      }
    },

    onSaved: MessageType.DIAGRAM_CUSTOM_EDITOR_SAVE,

    extractSavedContent(msg: Record<string, unknown>): string {
      return typeof msg.text === "string" ? msg.text : "";
    },

    serializeContent(data: unknown): string {
      return typeof data === "string" ? data : "";
    },

    defaultFilename(docName: string, index: number): string {
      return `${docName}-diagram-${index}.${format.id}`;
    },

    stub: "",
  };
}

for (const format of cliDiagramFormats()) {
  registerRenderer(cliLinkedRenderer(format));
}
