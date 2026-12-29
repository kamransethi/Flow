/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import {
  Node,
  mergeAttributes,
  textblockTypeInputRule,
  type Editor,
} from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { MarkdownToken } from "@tiptap/core";
import { emitExtensionEvent } from "../core/extensionEventBus";
import { createSelect } from "../core/uiDomFields";
import type { EmbedErrorOptions } from "../core/uiDomEmbedCard";
import { emitOfkFenceInfo, parseOfkFenceInfo } from "../../shared/ofkFenceInfo";
import { DIAGRAM_FENCE_DESCRIPTORS } from "../../shared/diagramFences";
import type { OfkProblem, OfkRenderResult } from "../../shared/ofkTypes";
import {
  createTextDiagramCard,
  diagramIndex,
  isCardControl,
  type TextDiagramCardHandle,
} from "./textDiagramCard";
import { requestOfkRender } from "./ofkRenderClient";
import { mountOfkSvg } from "./ofkSvg";
import { getFlowTheme } from "../shared/flowTheme";

interface OfkSvgResult {
  svg: string;
  views: string[];
  view: string | null;
  problems: OfkProblem[];
}

interface OfkErrorInfo {
  reason: string;
  problems: OfkProblem[];
}

export function describeProblems(problems: OfkProblem[]): string {
  return problems
    .map((p) => `Line ${p.line}: ${p.message}${p.hint ? ` (${p.hint})` : ""}`)
    .join("\n");
}

function errorOptions(
  info: OfkErrorInfo,
  onEdit?: () => void,
): EmbedErrorOptions {
  const first = info.problems[0];
  return {
    message: "OpenFlowKit could not render this diagram",
    reason: first ? `Line ${first.line}: ${first.message}` : info.reason,
    hint: onEdit
      ? "Edit the source to fix it."
      : "The preview updates as you type.",
    detail:
      info.problems.length > 1 ? describeProblems(info.problems) : undefined,
    onRetry: onEdit,
    retryLabel: "Edit diagram",
  };
}

// ── Markdown ─────────────────────────────────────────────────────────────────

export function parseOfkMarkdown(
  token: MarkdownToken,
): { view: string | null; extras: string[]; text: string } | null {
  if (token.type !== "code" || token.codeBlockStyle === "indented") return null;
  const raw = (token.raw ?? "").trimStart();
  const info = parseOfkFenceInfo(token.lang || "");
  const rawInfo = /^`{3,}\s*(ofk(?:[ \t][^\n]*)?)\s*(?:\n|$)/i.exec(raw);
  const parsed = info ?? (rawInfo ? parseOfkFenceInfo(rawInfo[1]) : null);
  if (!parsed) return null;
  return { view: parsed.view, extras: parsed.extras, text: token.text ?? "" };
}

export function renderOfkFence(
  attrs: { view?: string | null; extras?: string[] } | undefined,
  body: string,
): string {
  const info = emitOfkFenceInfo({
    view: attrs?.view ?? null,
    extras: attrs?.extras ?? [],
  });
  return `\`\`\`${info}\n${body.replace(/\s+$/, "")}\n\`\`\``;
}

// ── Node view ────────────────────────────────────────────────────────────────

interface NodeViewProps {
  node: ProseMirrorNode;
  getPos: () => number | undefined;
  editor: Editor;
}

function createOfkNodeView({ node, getPos, editor }: NodeViewProps) {
  let view: string | null = (node.attrs.view as string | null) ?? null;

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

  const setView = (next: string | null) => {
    view = next;
    const pos = getPos();
    if (typeof pos !== "number") return;
    const { state, dispatch } = editor.view;
    const nodeAt = state.doc.nodeAt(pos);
    if (!nodeAt) return;
    dispatch(
      state.tr.setNodeMarkup(pos, undefined, { ...nodeAt.attrs, view: next }),
    );
  };

  const render = async (source: string, isStale: () => boolean) => {
    const result: OfkRenderResult = await requestOfkRender(
      source,
      view,
      getFlowTheme(editor.view.dom),
    );
    if (isStale()) return { kind: "stale" as const };
    if (!result.svg) {
      return {
        kind: "error" as const,
        error: {
          reason: result.unavailable ?? "Nothing to draw",
          problems: result.problems,
        },
      };
    }
    return {
      kind: "svg" as const,
      svg: result.svg,
      views: result.views,
      view: result.view,
      problems: result.problems,
    };
  };

  const mountSvg = (target: HTMLElement, result: OfkSvgResult) => {
    const holder = document.createElement("div");
    mountOfkSvg(holder, result.svg);
    const children: HTMLElement[] = [];
    if (result.views.length > 1) {
      const picker = createSelect({
        ariaLabel: "View",
        size: "sm",
        className: "ofk-view-picker",
        value: result.view ?? result.views[0],
        options: result.views.map((v) => ({ value: v, label: v })),
      });
      for (const type of ["click", "dblclick", "mousedown"]) {
        picker.addEventListener(type, (e) => e.stopPropagation());
      }
      picker.addEventListener("change", () => {
        setView(picker.value);
        diagram.rerender();
      });
      children.push(picker);
    }
    children.push(holder);
    if (result.problems.length > 0) {
      const list = document.createElement("ul");
      list.className = "ofk-problems";
      for (const p of result.problems) {
        const li = document.createElement("li");
        li.dataset.severity = p.severity;
        li.textContent = `Line ${p.line}: ${p.message}`;
        list.appendChild(li);
      }
      children.push(list);
    }
    target.replaceChildren(...children);
  };

  const fence = DIAGRAM_FENCE_DESCRIPTORS.ofk;
  const diagram: TextDiagramCardHandle = createTextDiagramCard<
    OfkErrorInfo,
    OfkSvgResult
  >({
    type: fence.format,
    label: "OpenFlowKit diagram",
    classPrefix: fence.format,
    sourceLabel: "OpenFlowKit source",
    loadingLabel: "Rendering diagram…",
    copyLabel: "Copy OpenFlowKit source",
    emptyDiagram: {
      icon: "type-hierarchy",
      title: "Empty OpenFlowKit diagram",
      description: "Add OpenFlowKit source to draw a diagram.",
    },
    content: node.textContent,
    render,
    mountSvg,
    errorOptions,
    commit,
    selectNode,
    editInlineTarget: { editor, getPos },
    openViewer: fence.viewer
      ? (svg: string, source: string) => {
          const pos = getPos();
          emitExtensionEvent("diagram:open-viewer", {
            kind: "ofk",
            index:
              typeof pos === "number"
                ? diagramIndex(editor.state.doc, node.type.name, pos)
                : 1,
            svg,
            source,
          });
        }
      : undefined,
    moreActions: (getContent) => [
      {
        id: "convert-to-drawing",
        label: "Convert to drawing…",
        icon: "edit-session",
        onSelect: () =>
          emitExtensionEvent("ofk:convert-to-drawing", {
            editor,
            getPos,
            source: getContent(),
            view,
          }),
      },
      {
        id: "edit-on-canvas",
        label: "Edit on canvas",
        icon: "edit",
        onSelect: () =>
          emitExtensionEvent("ofk:edit-on-canvas", { code: getContent() }),
      },
      {
        id: "open-source",
        label: "Open in text editor",
        icon: "go-to-file",
        onSelect: () =>
          emitExtensionEvent("ofk:edit-source", { code: getContent() }),
      },
    ],
  });
  const root = diagram.root;

  return {
    dom: root,
    update: (updated: ProseMirrorNode) => {
      if (updated.type.name !== "ofk") return false;
      const nextView = (updated.attrs.view as string | null) ?? null;
      const viewChanged = nextView !== view;
      view = nextView;
      if (viewChanged) diagram.rerender();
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

export const Ofk = Node.create({
  name: "ofk",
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
        default: "ofk",
        parseHTML: (element) => element.getAttribute("data-language"),
        renderHTML: (attributes) => ({ "data-language": attributes.language }),
      },
      view: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-view"),
        renderHTML: (attributes) =>
          attributes.view ? { "data-view": attributes.view } : {},
      },
      extras: { default: [], rendered: false },
    };
  },

  parseHTML() {
    return [
      { tag: 'pre[data-language="ofk"]', preserveWhitespace: "full" },
      {
        tag: "pre",
        preserveWhitespace: "full",
        getAttrs: (element: HTMLElement) => {
          const code = element.querySelector("code");
          if (!code) return false;
          if (code.classList.contains("language-ofk")) return {};
          if (code.getAttribute("data-language") === "ofk") return {};
          return false;
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "pre",
      mergeAttributes(HTMLAttributes, {
        "data-language": "ofk",
        class: "ofk-diagram",
      }),
      ["code", { class: "language-ofk" }, 0],
    ];
  },

  markdownTokenName: "code",

  parseMarkdown: (token, helpers) => {
    const parsed = parseOfkMarkdown(token);
    if (!parsed) return [];
    const content = parsed.text ? [helpers.createTextNode(parsed.text)] : [];
    return helpers.createNode(
      "ofk",
      { language: "ofk", view: parsed.view, extras: parsed.extras },
      content,
    );
  },

  renderMarkdown: (node, helpers) =>
    renderOfkFence(
      node.attrs as { view?: string | null; extras?: string[] },
      helpers.renderChildren(node.content || [], "\n"),
    ),

  addNodeView() {
    return ({ node, getPos, editor }) =>
      createOfkNodeView({ node, getPos, editor });
  },

  addInputRules() {
    return [
      textblockTypeInputRule({
        find: /^```ofk\s$/,
        type: this.type,
        getAttributes: () => ({ language: "ofk", view: null, extras: [] }),
      }),
    ];
  },
});

import type { TipTapPlugin } from "../core/tipTapPlugin";

export const plugin: TipTapPlugin = {
  name: "ofk",
  build(_ctx) {
    return Ofk;
  },
};
