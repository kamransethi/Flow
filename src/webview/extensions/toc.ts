/**
 * toc.ts — TipTap node extension for ```toc``` fenced blocks.
 *
 * Block format (text content of the node):
 *
 *   level: 3
 *
 * `level` is the maximum heading depth to include (H1–H{level}).
 * The NodeView renders a live nested list computed from the editor document.
 * Nothing is written back to the document — the view is always fresh.
 *
 * When a toc block is present, a "back to TOC" widget decoration is injected
 * at the end of every heading covered by that block.
 */

import { Node, mergeAttributes } from "@tiptap/core";
import { createIcon } from "../core/uiDomButtons";
import type { Editor } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { scrollToHeading } from "../utils/scrollToHeading";
import { DialogSystem } from "../core/dialogSystem";
import { createEmbedCard } from "../core/uiDomEmbedCard";
import { debounce } from "../utils/debounce";
import { stripObsidianComments } from "../../shared/reviewComments";

// ── Config ────────────────────────────────────────────────────────────────────

interface TocConfig {
  level: number;
}

function parseTocContent(text: string): TocConfig {
  let level = 3;
  for (const line of text.split("\n")) {
    const colonIdx = line.indexOf(":");
    if (colonIdx < 0) continue;
    const key = line.slice(0, colonIdx).trim();
    const value = line.slice(colonIdx + 1).trim();
    if (key === "level") {
      const parsed = parseInt(value, 10);
      if (parsed >= 1 && parsed <= 6) level = parsed;
    }
  }
  return { level };
}

// ── Heading scanner ───────────────────────────────────────────────────────────

interface TocHeading {
  level: number;
  text: string;
  pos: number;
}

function collectHeadings(editor: Editor, maxLevel: number): TocHeading[] {
  const headings: TocHeading[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "heading" && node.attrs.level <= maxLevel) {
      headings.push({
        level: node.attrs.level,
        text: stripObsidianComments(node.textContent).trim(),
        pos,
      });
    }
  });
  return headings;
}

// ── Back-link decoration plugin ───────────────────────────────────────────────

const tocBacklinkKey = new PluginKey("tocBacklink");

/**
 * Scans `doc` for tocBlock nodes and heading nodes.
 * For each heading covered by at least one TOC, injects a widget decoration
 * at the end of the heading that scrolls back to the nearest covering TOC.
 */
function buildBacklinkDecorations(
  doc: ReturnType<Editor["state"]["doc"]["type"]["create"]>,
  editor: Editor,
): DecorationSet {
  // Collect all toc blocks: pos + maxLevel
  const tocBlocks: { pos: number; maxLevel: number }[] = [];
  doc.descendants((node: any, pos: number) => {
    if (node.type.name === "tocBlock") {
      tocBlocks.push({
        pos,
        maxLevel: parseTocContent(node.textContent).level,
      });
    }
  });

  if (tocBlocks.length === 0) return DecorationSet.empty;

  const decos: Decoration[] = [];

  doc.descendants((node: any, pos: number) => {
    if (node.type.name !== "heading") return;
    const headingLevel: number = node.attrs.level;

    // Find the nearest TOC (by doc-position distance) that covers this heading level.
    let bestToc: { pos: number } | null = null;
    let bestDist = Infinity;
    for (const toc of tocBlocks) {
      if (toc.maxLevel >= headingLevel) {
        const dist = Math.abs(toc.pos - pos);
        if (dist < bestDist) {
          bestDist = dist;
          bestToc = toc;
        }
      }
    }

    if (!bestToc) return;

    const tocPos = bestToc.pos;
    // Widget sits just before the heading's closing boundary (end of inline content).
    const widgetPos = pos + node.nodeSize - 1;

    const widget = document.createElement("span");
    widget.className = "toc-backlink";
    widget.title = "Back to contents";
    widget.contentEditable = "false";

    widget.appendChild(createIcon("fold-up", 16));

    widget.addEventListener("mousedown", (e) => {
      // mousedown to beat ProseMirror's focus-steal; preventDefault keeps selection
      e.preventDefault();
      e.stopPropagation();
      // scrollToHeading walks for h1-h6 elements and won't find a tocBlock.
      // Instead, resolve the NodeView's DOM element directly and scroll to it.
      requestAnimationFrame(() => {
        try {
          const tocDom = editor.view.nodeDOM(tocPos);
          if (tocDom instanceof HTMLElement) {
            const toolbar = document.querySelector(".formatting-toolbar");
            const toolbarHeight = toolbar
              ? toolbar.getBoundingClientRect().height
              : 0;
            const rect = tocDom.getBoundingClientRect();
            document.documentElement.scrollTop =
              document.documentElement.scrollTop +
              rect.top -
              toolbarHeight -
              16;
          }
        } catch {
          // pos may be stale if doc changed between render and click — ignore
        }
      });
    });

    decos.push(
      Decoration.widget(widgetPos, widget, { side: 1, key: `toc-back-${pos}` }),
    );
  });

  return DecorationSet.create(doc as any, decos);
}

// ── TipTap Node definition ────────────────────────────────────────────────────

export const TocBlock = Node.create({
  name: "tocBlock",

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
        default: "toc",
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
        tag: 'pre[data-language="toc"]',
        preserveWhitespace: "full",
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "pre",
      mergeAttributes(HTMLAttributes, {
        "data-language": "toc",
        class: "toc-block-raw",
      }),
      ["code", {}, 0],
    ];
  },

  markdownTokenName: "code",

  parseMarkdown: (token, helpers) => {
    const language = (token.lang || "").toLowerCase();
    if (
      token.type !== "code" ||
      token.codeBlockStyle === "indented" ||
      language !== "toc"
    ) {
      return [];
    }
    const text = token.text ?? "";
    const content = text ? [helpers.createTextNode(text)] : [];
    return helpers.createNode("tocBlock", { language: "toc" }, content);
  },

  renderMarkdown: (node, helpers) => {
    const body = helpers
      .renderChildren(node.content || [], "\n")
      .replace(/\s+$/, "");
    return `\`\`\`toc\n${body}\n\`\`\``;
  },

  addNodeView() {
    return ({ node: initialNode, getPos, editor }) => {
      let currentNode = initialNode;

      // ── DOM skeleton ────────────────────────────────────────────────────────

      function editSettings() {
        const cfg = parseTocContent(currentNode.textContent);
        void DialogSystem.form({
          title: "Edit table of contents",
          size: "sm",
          primary: "Save",
          fields: [
            {
              name: "level",
              label: "Max heading depth",
              type: "select",
              value: String(Math.min(6, Math.max(1, cfg.level))),
              hint: "Headings up to this level are listed",
              options: [1, 2, 3, 4, 5, 6].map((n) => ({
                value: String(n),
                label: n === 1 ? "H1 only" : `H1 to H${n}`,
              })),
            },
          ],
          onSubmit: (values) => {
            const newLevel = Math.min(
              6,
              Math.max(1, parseInt(values.level, 10) || 3),
            );
            const pos = typeof getPos === "function" ? getPos() : undefined;
            if (pos === undefined) return;
            const { state } = editor;
            const nodeAt = state.doc.nodeAt(pos);
            if (!nodeAt) return;
            const tr = state.tr.replaceWith(
              pos + 1,
              pos + nodeAt.nodeSize - 1,
              state.schema.text(`level: ${newLevel}`),
            );
            editor.view.dispatch(tr);
          },
        });
      }

      // Headerless embed card (ADR 0008): toolbar overlaid top-right.
      const card = createEmbedCard({
        type: "toc",
        label: "Contents",
        extraClass: "toc-block",
        openEditor: {
          label: "Edit settings",
          icon: "settings",
          onSelect: editSettings,
        },
      });
      card.toolbar
        .querySelector('[data-action="open"]')
        ?.classList.add("toc-block-edit-btn");
      const container = card.root;

      // ── Renderer ────────────────────────────────────────────────────────────

      function render() {
        const cfg = parseTocContent(currentNode.textContent);
        const headings = collectHeadings(editor, cfg.level);

        if (headings.length === 0) {
          card.showEmpty({ icon: "list-tree", title: "No headings yet" });
          return;
        }

        const body = document.createElement("nav");
        body.className = "toc-block-body";
        body.setAttribute("aria-label", "Contents");
        const caption = document.createElement("div");
        caption.className = "toc-block-label";
        caption.textContent = "Contents";
        body.appendChild(caption);

        const minLevel = Math.min(...headings.map((h) => h.level));
        const rootList = document.createElement("ul");
        rootList.className = "toc-block-list";

        // Stack tracks the active <ul> at each heading depth level.
        // Pop until top.level < heading.level (go up), then either
        // reuse the top (sibling) or push a new nested <ul> (deeper).
        const stack: { level: number; ul: HTMLUListElement }[] = [
          { level: minLevel, ul: rootList },
        ];

        for (const heading of headings) {
          while (
            stack.length > 1 &&
            stack[stack.length - 1].level > heading.level
          ) {
            stack.pop();
          }

          const li = document.createElement("li");
          li.className = "toc-block-item";

          const link = document.createElement("a");
          link.className = "toc-block-link";
          link.textContent = heading.text;
          link.href = "#";
          link.dataset.headingPos = String(heading.pos);

          const pos = heading.pos;
          link.addEventListener("click", (e) => {
            e.preventDefault();
            scrollToHeading(editor, pos);
          });

          li.appendChild(link);

          const top = stack[stack.length - 1];

          if (top.level === heading.level) {
            top.ul.appendChild(li);
          } else {
            // top.level < heading.level — go deeper
            const nestedUl = document.createElement("ul");
            nestedUl.className = "toc-block-list toc-block-list-nested";
            const lastLi = top.ul.lastElementChild;
            if (lastLi) {
              lastLi.appendChild(nestedUl);
            } else {
              top.ul.appendChild(nestedUl);
            }
            stack.push({ level: heading.level, ul: nestedUl });
            nestedUl.appendChild(li);
          }
        }

        body.appendChild(rootList);
        card.showPreview(body);
      }

      // ── Live update subscription ────────────────────────────────────────────

      const debouncedRender = debounce(render, 150);

      const onUpdate = () => {
        debouncedRender();
      };

      editor.on("update", onUpdate);
      render();

      // ── NodeView return ─────────────────────────────────────────────────────

      return {
        dom: container,

        update(updatedNode) {
          if (updatedNode.type !== currentNode.type) return false;
          currentNode = updatedNode;
          render();
          return true;
        },

        destroy() {
          editor.off("update", onUpdate);
          debouncedRender.cancel();
          card.destroy();
        },
      };
    };
  },

  addProseMirrorPlugins() {
    const editor = this.editor;

    return [
      new Plugin({
        key: tocBacklinkKey,
        state: {
          init(_config, state) {
            return buildBacklinkDecorations(state.doc as any, editor);
          },
          apply(tr, oldDecos) {
            if (!tr.docChanged) return oldDecos;
            return buildBacklinkDecorations(tr.doc as any, editor);
          },
        },
        props: {
          decorations(state) {
            return tocBacklinkKey.getState(state);
          },
        },
      }),
    ];
  },
});

import type { TipTapPlugin } from "../core/tipTapPlugin";

export const plugin: TipTapPlugin = {
  name: "tocBlock",
  build(_ctx) {
    return TocBlock;
  },
};
