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
import mermaid from "mermaid";
import { ensureMermaid, hasMermaidRuntime } from "../utils/mermaidLoader";
import { emitExtensionEvent } from "../core/extensionEventBus";
import type { EmbedErrorOptions } from "../core/uiDomEmbedCard";
import { MERMAID_SCHEME_EVENT } from "../shared/mermaidScheme";
import { registerMermaidExportRenderer } from "../shared/mermaidExportRenderer";
import { DIAGRAM_FENCE_DESCRIPTORS } from "../../shared/diagramFences";
import { buildMermaidConfig } from "./mermaidTheme";
import {
  TEXT_DIAGRAM_PREVIEW_DEBOUNCE_MS,
  createTextDiagramCard,
  diagramIndex,
  isCardControl,
} from "./textDiagramCard";
import { convertMermaidToExcalidraw } from "../features/mermaidToExcalidraw";

/** Renders currently between initialize and completion (see the queue below). */
let activeRenders = 0;

/**
 * Configure the Mermaid this module renders with (the global copy). Only
 * this module may call `mermaid.initialize`; see mermaidTheme.ts.
 */
function initializeMermaid(forceLight = false, scopeEl?: Element | null): void {
  if (!hasMermaidRuntime()) return;
  mermaid.initialize(buildMermaidConfig(forceLight, scopeEl));
}

// Mermaid may not be loaded yet (plain notes never load it); first render or a
// focus after load initializes it.
const reinitializeMermaid = (): void => {
  // A focus event must not swap the config under a render that is running.
  if (activeRenders === 0 && hasMermaidRuntime()) initializeMermaid();
};
window.addEventListener("focus", reinitializeMermaid);

/**
 * Remove orphan mermaid elements injected into body during render errors.
 */
function cleanupOrphanMermaidElements(id: string) {
  const orphan = document.getElementById(id);
  if (orphan && !orphan.closest(".mermaid-split-wrapper")) orphan.remove();

  const dOrphan = document.getElementById("d" + id);
  if (dOrphan && !dOrphan.closest(".mermaid-split-wrapper")) dOrphan.remove();

  document.querySelectorAll('body > svg[id^="mermaid-"]').forEach((el) => {
    if (!el.closest(".mermaid-split-wrapper")) el.remove();
  });
  document.querySelectorAll('body > div[id^="dmermaid-"]').forEach((el) => {
    if (!el.closest(".mermaid-split-wrapper")) el.remove();
  });
}

/**
 * Give the rendered diagram a determinate pixel width so the card can hug it.
 *
 * Mermaid emits `<svg width="100%" style="max-width: Npx">`. The percentage
 * width leaves the SVG's max-content size ambiguous, so a `width: fit-content`
 * card can't reliably resolve to the diagram's width (it may fall back to the
 * 300px default SVG size). Replace the percentage width with the pixel value
 * from the inline `max-width` (falling back to the viewBox width), making the
 * size deterministic so the card hugs correctly. No-op when a natural width
 * can't be determined (e.g. jsdom tests render a bare `<svg>`), so it never
 * breaks rendering.
 */
function normalizeSvgWidth(svg: SVGElement | null): void {
  if (!svg) return;

  let natural = parseFloat(svg.style.maxWidth);
  if (!Number.isFinite(natural) || natural <= 0) {
    const viewBox = svg.getAttribute("viewBox");
    const vbWidth = viewBox ? parseFloat(viewBox.split(/[\s,]+/)[2]) : NaN;
    natural = vbWidth;
  }
  if (!Number.isFinite(natural) || natural <= 0) return;

  // Replace the percentage width with the pixel value so the card's
  // `width: fit-content` can resolve to the diagram's actual width.
  svg.setAttribute("width", `${natural}`);
}

// ── Rendering ────────────────────────────────────────────────────────────────

/** Debounce between a keystroke in the split editor and its live re-render. */
export const MERMAID_PREVIEW_DEBOUNCE_MS = TEXT_DIAGRAM_PREVIEW_DEBOUNCE_MS;

/** Upper bound on the raw parser output shown under an error card. */
const MAX_ERROR_DETAIL = 2000;

export interface MermaidErrorInfo {
  /** One readable line: the parser's expectation, or the first message line. */
  summary: string;
  /** 1-based source line reported by the parser, when it reports one. */
  line: number | null;
  /** The full raw message (shown as preformatted text). */
  detail: string;
}

interface MermaidHash {
  line?: unknown;
  loc?: { first_line?: unknown };
}

/**
 * Turn whatever mermaid threw into a readable summary plus line number.
 * Jison-based grammars throw "Parse error on line N:\n<excerpt>\n---^\n
 * Expecting …" and attach `hash.loc.first_line`; newer grammars throw plain
 * messages. The result is plain text — callers render it with textContent.
 */
export function describeMermaidError(err: unknown): MermaidErrorInfo {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : err &&
            typeof err === "object" &&
            typeof (err as { message?: unknown }).message === "string"
          ? (err as { message: string }).message
          : "";
  const message = raw.trim() || "Invalid diagram syntax";

  let line: number | null = null;
  const fromMessage = /\bline\s+(\d+)/i.exec(message);
  if (fromMessage) {
    line = Number(fromMessage[1]);
  } else if (err && typeof err === "object" && "hash" in err) {
    const hash = (err as { hash?: MermaidHash }).hash;
    const first = hash?.loc?.first_line;
    if (typeof first === "number" && first > 0) line = first;
    else if (typeof hash?.line === "number") line = hash.line + 1;
  }

  const lines = message
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const isParseHeader = (l: string) => /^parse error on line \d+:?$/i.test(l);
  const expectation = lines.find((l) => /^expecting\b/i.test(l));
  const summary =
    expectation ?? lines.find((l) => !isParseHeader(l)) ?? message;

  return {
    summary,
    line,
    detail:
      message.length > MAX_ERROR_DETAIL
        ? `${message.slice(0, MAX_ERROR_DETAIL)}…`
        : message,
  };
}

export type MermaidRenderResult =
  | { kind: "stale" }
  | { kind: "error"; error: MermaidErrorInfo }
  | {
      kind: "svg";
      svg: string;
      bindFunctions?: (element: Element) => void;
    };

// Global queue to prevent concurrent mermaid renders mutating the DOM
let mermaidRenderQueue: Promise<void> = Promise.resolve();

/**
 * Run one render through the shared queue. Each job (re)initialises Mermaid
 * for itself, so a job with another colour scheme (the light export render)
 * never leaks into the next one, and nothing swaps the config mid-render.
 */
function enqueueRender<T>(job: () => Promise<T>): Promise<T> {
  const run = mermaidRenderQueue.then(async () => {
    activeRenders++;
    try {
      return await job();
    } finally {
      activeRenders--;
    }
  });
  mermaidRenderQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function newRenderId(): string {
  return `mermaid-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

/**
 * Parse then render `code` through the shared queue. `isStale` is checked
 * before the (expensive) render so superseded requests are skipped.
 */
async function renderMermaid(
  code: string,
  isStale: () => boolean,
  scopeEl?: Element | null,
): Promise<MermaidRenderResult> {
  const content = code.trim();
  if (!hasMermaidRuntime()) {
    try {
      await ensureMermaid();
    } catch (loadError) {
      return { kind: "error", error: describeMermaidError(loadError) };
    }
  }
  try {
    await mermaid.parse(content);
  } catch (parseError) {
    return { kind: "error", error: describeMermaidError(parseError) };
  }
  if (isStale()) return { kind: "stale" };

  const id = newRenderId();
  return enqueueRender(async (): Promise<MermaidRenderResult> => {
    if (isStale()) return { kind: "stale" };
    try {
      initializeMermaid(false, scopeEl);
      const { svg, bindFunctions } = await mermaid.render(id, content);
      return { kind: "svg", svg, bindFunctions };
    } catch (error) {
      return { kind: "error", error: describeMermaidError(error) };
    } finally {
      cleanupOrphanMermaidElements(id);
    }
  });
}

/**
 * Render `code` with Mermaid's built-in light `default` theme for export
 * (PDF, Word), whatever the editor theme or colour scheme. Goes
 * through the same queue as on-screen renders and sets the light config only
 * for its own job, so it cannot affect a render in flight. Returns the SVG
 * markup, or null when the source does not render.
 */
async function renderMermaidLight(code: string): Promise<string | null> {
  const content = code.trim();
  if (!content) return null;
  if (!hasMermaidRuntime()) {
    try {
      await ensureMermaid();
    } catch {
      return null;
    }
  }
  if (!hasMermaidRuntime()) return null;
  const id = newRenderId();
  return enqueueRender(async (): Promise<string | null> => {
    try {
      initializeMermaid(true);
      const { svg } = await mermaid.render(id, content);
      return svg;
    } catch {
      return null;
    } finally {
      cleanupOrphanMermaidElements(id);
    }
  });
}

registerMermaidExportRenderer(renderMermaidLight);

function mountSvg(
  target: HTMLElement,
  result: { svg: string; bindFunctions?: (element: Element) => void },
): void {
  // Mermaid's own output with securityLevel "strict".
  target.innerHTML = result.svg;
  result.bindFunctions?.(target);
  normalizeSvgWidth(target.querySelector("svg"));
}

/** Render a linked Mermaid file (`.mmd`) through the same queue as fences. */
export function renderMermaidSource(
  code: string,
  scopeEl?: Element | null,
): Promise<MermaidRenderResult> {
  return renderMermaid(code, () => false, scopeEl);
}

/** Mount a Mermaid render result into a linked-file preview card. */
export function mountMermaidSvg(
  target: HTMLElement,
  result: { svg: string; bindFunctions?: (element: Element) => void },
): void {
  mountSvg(target, result);
}

function mermaidErrorOptions(
  info: MermaidErrorInfo,
  onEdit?: () => void,
): EmbedErrorOptions {
  return {
    message: "Mermaid could not render this diagram",
    reason: info.line ? `Line ${info.line}: ${info.summary}` : info.summary,
    hint: onEdit
      ? "Edit the source to fix it."
      : "The preview updates as you type.",
    detail: info.detail !== info.summary ? info.detail : undefined,
    onRetry: onEdit,
    retryLabel: "Edit diagram",
  };
}

// ── Node view ────────────────────────────────────────────────────────────────

interface MermaidNodeViewProps {
  node: ProseMirrorNode;
  getPos: () => number | undefined;
  editor: Editor;
}

/**
 * The Mermaid block: the shared text-diagram card (embed card plus in-place
 * split editor) configured with the Mermaid renderer — editing never leaves
 * the WYSIWYG editor (UX review P-27).
 */
function createMermaidNodeView({ node, getPos, editor }: MermaidNodeViewProps) {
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

  const fence = DIAGRAM_FENCE_DESCRIPTORS.mermaid;
  const diagram = createTextDiagramCard<
    MermaidErrorInfo,
    { svg: string; bindFunctions?: (element: Element) => void }
  >({
    type: fence.format,
    label: "Mermaid diagram",
    classPrefix: fence.format,
    sourceLabel: "Mermaid source",
    loadingLabel: "Rendering diagram…",
    copyLabel: "Copy Mermaid source",
    emptyDiagram: {
      icon: "type-hierarchy",
      title: "Empty Mermaid diagram",
      description: "Add Mermaid source to draw a diagram.",
    },
    content: node.textContent,
    render: (code, isStale) => renderMermaid(code, isStale, editor.view.dom),
    mountSvg,
    errorOptions: mermaidErrorOptions,
    commit,
    selectNode,
    editInlineTarget: { editor, getPos },
    openViewer: fence.viewer
      ? (svg: string, source: string) => {
          const pos = getPos();
          emitExtensionEvent("diagram:open-viewer", {
            kind: "mermaid",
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
          convertMermaidToExcalidraw(editor, getPos, getContent()),
      },
      {
        id: "convert-to-ofk",
        label: "Convert to OpenFlowKit…",
        icon: "type-hierarchy",
        onSelect: () =>
          emitExtensionEvent("mermaid:convert-to-ofk", {
            editor,
            getPos,
            source: getContent(),
          }),
      },
      {
        id: "open-source",
        label: "Open in text editor",
        icon: "go-to-file",
        onSelect: () =>
          emitExtensionEvent("mermaid:edit-source", { code: getContent() }),
      },
    ],
  });
  const root = diagram.root;
  const onSchemeChange = () => diagram.rerender();

  window.addEventListener(MERMAID_SCHEME_EVENT, onSchemeChange);

  return {
    dom: root,
    update: (updatedNode: ProseMirrorNode) => {
      if (updatedNode.type.name !== "mermaid") return false;
      diagram.setContent(updatedNode.textContent);
      return true;
    },
    selectNode: () => {
      root.classList.add("highlighted");
    },
    deselectNode: () => {
      root.classList.remove("highlighted");
    },
    stopEvent: (event: Event) => isCardControl(event.target),
    // No contentDOM: the card's own DOM (source textarea, live preview,
    // toolbar) is never document content.
    ignoreMutation: () => true,
    destroy: () => {
      window.removeEventListener(MERMAID_SCHEME_EVENT, onSchemeChange);
      diagram.destroy();
    },
  };
}

export const Mermaid = Node.create({
  name: "mermaid",

  priority: 200,

  group: "block",

  content: "text*",

  marks: "",

  code: true,

  defining: true,

  isolating: true,
  selectable: true,
  draggable: true,

  onDestroy() {
    window.removeEventListener("focus", reinitializeMermaid);
  },

  addAttributes() {
    return {
      language: {
        default: "mermaid",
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
        tag: 'pre[data-language="mermaid"]',
        preserveWhitespace: "full",
      },
      {
        tag: "pre",
        preserveWhitespace: "full",
        getAttrs: (element: HTMLElement) => {
          const code = element.querySelector("code");
          if (!code) return false;
          if (code.classList.contains("language-mermaid")) return {};
          if (code.getAttribute("data-language") === "mermaid") return {};
          return false;
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "pre",
      mergeAttributes(HTMLAttributes, {
        "data-language": "mermaid",
        class: "mermaid-diagram",
      }),
      ["code", { class: "language-mermaid" }, 0],
    ];
  },

  markdownTokenName: "code",

  parseMarkdown: (token, helpers) => {
    const language = (token.lang || "").toLowerCase();
    // token.raw can have 2 leading spaces when @tiptap/markdown re-processes a
    // fenced code block that follows a paragraph inside a 4-char list marker
    // (e.g. "1.  "). trimStart() is the same guard applied in codeBlockShikiWithUi.
    // The primary `language === "mermaid"` check is sufficient in practice because
    // marked.js always sets token.lang; the raw check is a defensive fallback.
    const rawTrimmed = (token.raw ?? "").trimStart();
    const isMermaidFence =
      token.type === "code" &&
      token.codeBlockStyle !== "indented" &&
      (language === "mermaid" || rawTrimmed.startsWith("```mermaid"));

    if (!isMermaidFence) {
      return [];
    }

    const text = token.text ?? "";
    const content = text ? [helpers.createTextNode(text)] : [];

    return helpers.createNode("mermaid", { language: "mermaid" }, content);
  },

  renderMarkdown: (node, helpers) => {
    const language = (node.attrs?.language as string) || "mermaid";
    const body = helpers
      .renderChildren(node.content || [], "\n")
      .replace(/\s+$/, "");
    const content = body.length > 0 ? body : "";
    return `\`\`\`${language}\n${content}\n\`\`\``;
  },

  addNodeView() {
    return ({ node, getPos, editor }) =>
      createMermaidNodeView({ node, getPos, editor });
  },

  addInputRules() {
    return [
      textblockTypeInputRule({
        find: /^```mermaid\s$/,
        type: this.type,
        getAttributes: () => ({ language: "mermaid" }),
      }),
    ];
  },
});

import type { TipTapPlugin } from "../core/tipTapPlugin";

export const plugin: TipTapPlugin = {
  name: "mermaid",
  build(_ctx) {
    return Mermaid;
  },
};
