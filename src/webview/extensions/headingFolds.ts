/**
 * Collapsible sections (per-tab presentation only): a fold toggle beside each
 * heading hides the blocks under it until the next heading of the same or a
 * higher level. Fold state lives in plugin state, never in the Markdown.
 *
 * Toggle with the button, or Mod+Enter while the caret is in a heading.
 */

import { Extension } from "@tiptap/core";
import {
  NodeSelection,
  Plugin,
  PluginKey,
  type EditorState,
} from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { createIcon } from "../core/uiDomButtons";
import type { Node as PMNode } from "@tiptap/pm/model";
import type { TipTapPlugin } from "../core/tipTapPlugin";

export interface HeadingFoldState {
  folded: number[];
}

export const headingFoldKey = new PluginKey<HeadingFoldState>("headingFolds");

interface TopBlock {
  node: PMNode;
  pos: number;
  level: number;
  isHeading: boolean;
}

function topBlocks(state: EditorState): TopBlock[] {
  const out: TopBlock[] = [];
  state.doc.forEach((node, pos) => {
    const isHeading = node.type.name === "heading";
    out.push({
      node,
      pos,
      isHeading,
      level: Number(node.attrs.level) || 1,
    });
  });
  return out;
}

function toggleFold(view: EditorView, pos: number): void {
  view.dispatch(
    view.state.tr
      .setMeta(headingFoldKey, { togglePos: pos })
      .setMeta("addToHistory", false),
  );
}

function foldButton(
  view: EditorView,
  pos: number,
  folded: boolean,
): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "heading-fold-toggle";
  button.tabIndex = -1;
  button.contentEditable = "false";
  button.setAttribute("aria-expanded", String(!folded));
  button.setAttribute(
    "aria-label",
    folded ? "Expand section" : "Collapse section",
  );
  button.title = folded ? "Expand section (⌘↩)" : "Collapse section (⌘↩)";
  button.dataset.testid = "heading-fold-toggle";
  button.dataset.folded = folded ? "true" : "false";
  button.appendChild(createIcon(folded ? "chevron-right" : "chevron-down", 14));
  button.addEventListener("mousedown", (e) => e.preventDefault());
  button.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    toggleFold(view, pos);
  });
  return button;
}

export function buildHeadingFoldDecorations(state: EditorState): DecorationSet {
  const stateValue = headingFoldKey.getState(state) ?? { folded: [] };
  const foldedSet = new Set(stateValue.folded);
  const blocks = topBlocks(state);
  const decos: Decoration[] = [];
  let hiddenBy: number | null = null;

  blocks.forEach((block, index) => {
    if (hiddenBy !== null && block.isHeading && block.level <= hiddenBy) {
      hiddenBy = null;
    }
    if (hiddenBy !== null) {
      decos.push(
        Decoration.node(block.pos, block.pos + block.node.nodeSize, {
          class: "heading-folded",
        }),
      );
      return;
    }
    if (!block.isHeading) return;
    const isFolded = foldedSet.has(block.pos);
    decos.push(
      Decoration.node(block.pos, block.pos + block.node.nodeSize, {
        class: `heading-foldable${isFolded ? " heading-collapsed" : ""}`,
      }),
    );
    decos.push(
      Decoration.widget(
        block.pos + 1,
        (view) => foldButton(view, block.pos, isFolded),
        {
          side: -1,
          ignoreSelection: true,
          stopEvent: () => true,
          key: `fold-${block.pos}-${isFolded ? 1 : 0}`,
        },
      ),
    );
    if (isFolded) {
      let count = 0;
      for (let j = index + 1; j < blocks.length; j++) {
        const next = blocks[j];
        if (next.isHeading && next.level <= block.level) break;
        count++;
      }
      if (count > 0) {
        decos.push(
          Decoration.widget(
            block.pos + block.node.nodeSize,
            () => {
              const chip = document.createElement("span");
              chip.className = "heading-fold-count";
              chip.dataset.testid = "heading-fold-count";
              chip.append(
                createIcon("eye-closed", 14),
                document.createTextNode(
                  `${count} ${count === 1 ? "block" : "blocks"} hidden`,
                ),
              );
              return chip;
            },
            {
              side: 1,
              ignoreSelection: true,
              stopEvent: () => true,
              key: `fold-count-${block.pos}-${count}`,
            },
          ),
        );
      }
      hiddenBy = block.level;
    }
  });
  return DecorationSet.create(state.doc, decos);
}

function headingPosAtSelection(state: EditorState): number | null {
  const sel = state.selection;
  if (
    sel instanceof NodeSelection &&
    sel.node.type.name === "heading" &&
    sel.$from.depth === 0
  ) {
    return sel.from;
  }
  const { $from } = sel;
  if ($from.depth >= 1 && $from.node(1).type.name === "heading") {
    return $from.before(1);
  }
  return null;
}

export const HeadingFolds = Extension.create({
  name: "headingFolds",
  addKeyboardShortcuts() {
    return {
      "Mod-Enter": () => {
        const pos = headingPosAtSelection(this.editor.state);
        if (pos === null) return false;
        toggleFold(this.editor.view, pos);
        return true;
      },
    };
  },
  addProseMirrorPlugins() {
    return [
      new Plugin<HeadingFoldState>({
        key: headingFoldKey,
        state: {
          init: () => ({ folded: [] }),
          apply(tr, value) {
            const meta = tr.getMeta(headingFoldKey) as
              { togglePos?: number } | undefined;
            let folded = value.folded;
            if (tr.docChanged) {
              folded = folded.map((pos) => tr.mapping.map(pos, 0));
            }
            if (typeof meta?.togglePos === "number") {
              const pos = meta.togglePos;
              folded = folded.includes(pos)
                ? folded.filter((p) => p !== pos)
                : [...folded, pos];
            }
            const next = folded.filter(
              (pos) => tr.doc.nodeAt(pos)?.type.name === "heading",
            );
            return { folded: next };
          },
        },
        props: {
          decorations: (state) => buildHeadingFoldDecorations(state),
        },
      }),
    ];
  },
});

export const plugin: TipTapPlugin = {
  name: "headingFolds",
  build(_ctx) {
    return HeadingFolds;
  },
};
