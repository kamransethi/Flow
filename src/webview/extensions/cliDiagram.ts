/**
 * Registry-driven fenced blocks for CLI diagram formats (```d2, ```dot):
 * source lives in the fence, the host renders SVG through the CLI seam, and
 * the shared text-diagram card supplies the split editor and error states.
 * A missing CLI links to its download page and offers Check again.
 */

import {
  Node,
  mergeAttributes,
  textblockTypeInputRule,
  type Editor,
  type MarkdownToken,
  type Node as TipTapNode,
} from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { TipTapPlugin } from "../core/tipTapPlugin";
import type { EmbedErrorOptions, EmbedType } from "../core/uiDomEmbedCard";
import { cliDiagramFormats } from "../../shared/diagramFormats";
import type {
  DiagramFormatId,
  GeneratedDiagramFormat,
} from "../../shared/diagramRegistry.generated";
import type { CliDiagramError } from "../../shared/cliDiagramTypes";
import {
  createTextDiagramCard,
  diagramIndex,
  isCardControl,
  type TextDiagramCardHandle,
} from "./textDiagramCard";
import { emitExtensionEvent } from "../core/extensionEventBus";
import {
  mountCliDiagramSvg,
  openCliDiagramDocs,
  requestCliDiagramRender,
} from "../shared/cliDiagramClient";
import { cliDiagramErrorModel } from "../shared/cliDiagramInstall";

export function parseCliDiagramFence(
  format: GeneratedDiagramFormat,
  token: MarkdownToken,
): string | null {
  if (token.type !== "code" || token.codeBlockStyle === "indented") return null;
  const lang = (token.lang ?? "").trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  const accepted = [format.fence, ...format.aliases]
    .filter((value): value is string => Boolean(value))
    .map((value) => value.toLowerCase());
  if (!accepted.includes(lang)) return null;
  return token.text ?? "";
}

export function renderCliDiagramFence(formatId: string, body: string): string {
  return `\`\`\`${formatId}\n${body.replace(/\s+$/, "")}\n\`\`\``;
}

interface NodeViewProps {
  node: ProseMirrorNode;
  getPos: () => number | undefined;
  editor: Editor;
}

function createCliDiagramNodeView(
  format: GeneratedDiagramFormat,
  { node, getPos, editor }: NodeViewProps,
) {
  let card: TextDiagramCardHandle | null = null;

  const selectNode = () => {
    const pos = getPos();
    if (typeof pos === "number") editor.commands.setNodeSelection(pos);
  };

  const commit = (next: string) => {
    const pos = getPos();
    if (typeof pos !== "number") return;
    const { state, dispatch } = editor.view;
    const nodeAt = state.doc.nodeAt(pos);
    if (!nodeAt) return;
    const tr = state.tr;
    if (next) {
      tr.replaceWith(
        pos + 1,
        pos + 1 + nodeAt.content.size,
        state.schema.text(next),
      );
    } else {
      tr.delete(pos + 1, pos + 1 + nodeAt.content.size);
    }
    dispatch(tr);
  };

  const errorOptions = (
    error: CliDiagramError,
    onEdit?: () => void,
  ): EmbedErrorOptions => {
    const model = cliDiagramErrorModel(error, {
      onOpenDocs: () => openCliDiagramDocs(format.id),
      onCheckAgain: () => card?.rerender({ recheck: true }),
      ...(onEdit ? { onEditDiagram: onEdit } : {}),
    });
    return { ...model };
  };

  const diagram = createTextDiagramCard<CliDiagramError, { svg: string }>({
    type: format.id as EmbedType,
    label: `${format.label} diagram`,
    classPrefix: format.id,
    sourceLabel: `${format.label} source`,
    loadingLabel: `Rendering ${format.label}\u2026`,
    copyLabel: `Copy ${format.label} source`,
    emptyDiagram: {
      icon: "type-hierarchy",
      title: `Empty ${format.label} diagram`,
      description: `Add ${format.label} source to draw a diagram.`,
    },
    content: node.textContent,
    render: async (source, isStale, options) => {
      const result = await requestCliDiagramRender(format.id, source, options);
      if (isStale()) return { kind: "stale" };
      if (!result.ok) return { kind: "error", error: result.error };
      return { kind: "svg", svg: result.svg };
    },
    mountSvg: (target, result) => mountCliDiagramSvg(target, result.svg),
    errorOptions,
    commit,
    selectNode,
    editInlineTarget: { editor, getPos },
    openViewer: format.viewer.open
      ? (svg: string, source: string) => {
          const pos = getPos();
          emitExtensionEvent("diagram:open-viewer", {
            kind: format.id as DiagramFormatId,
            index:
              typeof pos === "number"
                ? diagramIndex(editor.state.doc, node.type.name, pos)
                : 1,
            svg,
            source,
          });
        }
      : undefined,
  });
  card = diagram;
  const root = diagram.root;

  return {
    dom: root,
    update: (updated: ProseMirrorNode) => {
      if (updated.type.name !== format.id) return false;
      diagram.setContent(updated.textContent);
      return true;
    },
    selectNode: () => root.classList.add("highlighted"),
    deselectNode: () => root.classList.remove("highlighted"),
    stopEvent: (event: Event) => isCardControl(event.target),
    ignoreMutation: () => true,
    destroy: () => diagram.destroy(),
  };
}

function createCliDiagramNode(format: GeneratedDiagramFormat): TipTapNode {
  return Node.create({
    name: format.id,
    priority: 200,
    group: "block",
    content: "text*",
    marks: "",
    code: true,
    defining: true,
    isolating: true,
    selectable: true,
    draggable: true,

    addAttributes() {
      return {
        language: {
          default: format.id,
          parseHTML: (element) => element.getAttribute("data-language"),
          renderHTML: (attributes) => ({
            "data-language": attributes.language,
          }),
        },
      };
    },

    parseHTML() {
      return [
        {
          tag: `pre[data-language="${format.id}"]`,
          preserveWhitespace: "full",
        },
        {
          tag: "pre",
          preserveWhitespace: "full",
          getAttrs: (element: HTMLElement) => {
            const code = element.querySelector("code");
            if (!code) return false;
            if (code.classList.contains(`language-${format.id}`)) return {};
            if (code.getAttribute("data-language") === format.id) return {};
            return false;
          },
        },
      ];
    },

    renderHTML({ HTMLAttributes }) {
      return [
        "pre",
        mergeAttributes(HTMLAttributes, {
          "data-language": format.id,
          class: "cli-diagram-source",
        }),
        ["code", { class: `language-${format.id}` }, 0],
      ];
    },

    markdownTokenName: "code",

    parseMarkdown: (token, helpers) => {
      const text = parseCliDiagramFence(format, token);
      if (text === null) return [];
      const content = text ? [helpers.createTextNode(text)] : [];
      return helpers.createNode(format.id, { language: format.id }, content);
    },

    renderMarkdown: (markdownNode, helpers) =>
      renderCliDiagramFence(
        format.id,
        helpers.renderChildren(markdownNode.content || [], "\n"),
      ),

    addNodeView() {
      return ({ node: viewNode, getPos, editor }) =>
        createCliDiagramNodeView(format, { node: viewNode, getPos, editor });
    },

    addInputRules() {
      return [
        textblockTypeInputRule({
          find: new RegExp(`^\`\`\`${format.fence}\\s$`),
          type: this.type,
          getAttributes: () => ({ language: format.id }),
        }),
      ];
    },
  });
}

export const plugin: TipTapPlugin = {
  name: "cliDiagram",
  build() {
    return cliDiagramFormats().map((format) => createCliDiagramNode(format));
  },
};
