/**
 * Multi-block selection: Esc selects the block under the cursor; Shift+Up/Down
 * extends across top-level blocks; one Flow-blue outline marks the selection
 * and a compact action bar joins Turn into, Duplicate, Copy, Move up/down and
 * Delete. Purely presentation state; the Markdown stays byte-identical.
 */

import { Extension, type Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import {
  NodeSelection,
  Plugin,
  PluginKey,
  Selection,
  TextSelection,
  type EditorState,
} from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { openBlockMenu } from "../core/blockMenu";
import { createButton, createIconButton } from "../core/uiDomButtons";
import { applyThemeScope } from "../shared/flowTheme";
import type { TipTapPlugin } from "../core/tipTapPlugin";
import { copyToClipboard, getRangeAsMarkdown } from "../utils/copyMarkdown";

export interface BlockSelectionState {
  anchorPos: number;
  headPos: number;
}

export const blockSelectionKey = new PluginKey<BlockSelectionState | null>(
  "blockSelection",
);

interface BlockRef {
  node: PMNode;
  pos: number;
}

function topBlocks(doc: EditorState["doc"]): BlockRef[] {
  const out: BlockRef[] = [];
  doc.forEach((node, pos) => out.push({ node, pos }));
  return out;
}

export interface SelectedBlocks {
  blocks: BlockRef[];
  firstIndex: number;
  lastIndex: number;
  fromPos: number;
  toPos: number;
}

export function selectedBlocks(state: EditorState): SelectedBlocks | null {
  const sel = blockSelectionKey.getState(state);
  if (!sel) return null;
  const blocks = topBlocks(state.doc);
  const a = blocks.findIndex((b) => b.pos === sel.anchorPos);
  const b = blocks.findIndex((b) => b.pos === sel.headPos);
  if (a < 0 || b < 0) return null;
  const firstIndex = Math.min(a, b);
  const lastIndex = Math.max(a, b);
  const first = blocks[firstIndex];
  const last = blocks[lastIndex];
  return {
    blocks: blocks.slice(firstIndex, lastIndex + 1),
    firstIndex,
    lastIndex,
    fromPos: first.pos,
    toPos: last.pos + last.node.nodeSize,
  };
}

function currentBlockPos(state: EditorState): number | null {
  const sel = state.selection;
  if (sel instanceof NodeSelection && sel.$from.depth === 0) return sel.from;
  const { $from } = sel;
  if ($from.depth === 0) return null;
  return $from.before(1);
}

function selectionAtBlock(state: EditorState, block: BlockRef): Selection {
  const inner = Selection.findFrom(state.doc.resolve(block.pos + 1), 1, true);
  if (
    inner &&
    inner.from >= block.pos &&
    inner.to <= block.pos + block.node.nodeSize
  ) {
    return inner;
  }
  if (NodeSelection.isSelectable(block.node)) {
    return NodeSelection.create(state.doc, block.pos);
  }
  return TextSelection.near(state.doc.resolve(block.pos + 1), 1);
}

export function buildBlockSelectionDecorations(
  state: EditorState,
): DecorationSet {
  const range = selectedBlocks(state);
  if (!range) return DecorationSet.empty;
  const decos: Decoration[] = [];
  for (const block of range.blocks) {
    decos.push(
      Decoration.node(block.pos, block.pos + block.node.nodeSize, {
        class: "block-selected",
      }),
    );
  }
  return DecorationSet.create(state.doc, decos);
}

function duplicateSelection(editor: Editor, range: SelectedBlocks): void {
  const { state } = editor;
  const content = state.doc.slice(range.fromPos, range.toPos).content;
  const insertAt = range.toPos;
  editor.view.dispatch(
    state.tr
      .insert(insertAt, content)
      .setMeta(blockSelectionKey, { clear: true })
      .scrollIntoView(),
  );
}

function copySelection(editor: Editor, range: SelectedBlocks): void {
  const markdown = getRangeAsMarkdown(editor, range.fromPos, range.toPos);
  void copyToClipboard(markdown);
}

function deleteSelection(editor: Editor, range: SelectedBlocks): void {
  const { state } = editor;
  const tr = state.tr;
  const total = topBlocks(state.doc).length;
  if (range.blocks.length >= total) {
    const paragraph = state.schema.nodes.paragraph?.createAndFill();
    if (paragraph) {
      tr.replaceWith(range.fromPos, range.toPos, paragraph);
      tr.setSelection(TextSelection.create(tr.doc, range.fromPos + 1));
    } else {
      tr.delete(range.fromPos, range.toPos);
    }
  } else {
    tr.delete(range.fromPos, range.toPos);
    const near = Math.min(range.fromPos, tr.doc.content.size);
    tr.setSelection(Selection.near(tr.doc.resolve(near), 1));
  }
  tr.setMeta(blockSelectionKey, { clear: true }).scrollIntoView();
  editor.view.dispatch(tr);
}

export function moveSelectedBlocks(editor: Editor, direction: -1 | 1): boolean {
  const range = selectedBlocks(editor.state);
  if (!range) return false;
  const blocks = topBlocks(editor.state.doc);
  const targetIndex =
    direction < 0 ? range.firstIndex - 1 : range.lastIndex + 1;
  if (targetIndex < 0 || targetIndex >= blocks.length) return true;
  const selected = range.blocks.map((b) => b.node);
  const sizesBeforeLast = selected
    .slice(0, -1)
    .reduce((sum, n) => sum + n.nodeSize, 0);
  const tr = editor.state.tr;
  let start: number;
  if (direction < 0) {
    const sibling = blocks[range.firstIndex - 1];
    tr.replaceWith(sibling.pos, range.toPos, [...selected, sibling.node]);
    start = sibling.pos;
  } else {
    const sibling = blocks[range.lastIndex + 1];
    const siblingEnd = sibling.pos + sibling.node.nodeSize;
    tr.replaceWith(range.fromPos, siblingEnd, [sibling.node, ...selected]);
    start = range.fromPos + sibling.node.nodeSize;
  }
  tr.setMeta(blockSelectionKey, {
    set: {
      anchorPos: start,
      headPos: start + sizesBeforeLast,
    },
  }).scrollIntoView();
  editor.view.dispatch(tr);
  return true;
}

function keepFocus(el: HTMLElement): void {
  el.addEventListener("mousedown", (e) => e.preventDefault());
}

function createBar(
  editor: Editor,
  range: SelectedBlocks,
  bar: HTMLElement,
): void {
  bar.replaceChildren();
  const count = document.createElement("span");
  count.className = "block-selection-count";
  count.textContent = `${range.blocks.length} ${range.blocks.length === 1 ? "block" : "blocks"} selected`;
  keepFocus(bar);
  const addIcon = (
    label: string,
    icon: string,
    testId: string,
    onClick: () => void,
  ) => {
    const button = createIconButton({
      label,
      icon,
      size: "sm",
      onClick,
    });
    button.dataset.testid = testId;
    keepFocus(button);
    bar.appendChild(button);
  };
  bar.appendChild(count);
  const turn = createButton({
    label: "Turn into",
    iconStart: "arrow-both",
    iconEnd: "chevron-down",
    variant: "ghost",
    size: "sm",
    onClick: () => {
      const first = range.blocks[0];
      if (!first) return;
      editor.view.dispatch(
        editor.state.tr.setSelection(selectionAtBlock(editor.state, first)),
      );
      openBlockMenu({
        editor,
        anchor: bar,
        surface: "blockHandle",
      });
    },
  });
  turn.dataset.testid = "block-selection-turn-into";
  keepFocus(turn);
  bar.appendChild(turn);
  addIcon("Duplicate (⌘D)", "copy", "block-selection-duplicate", () =>
    duplicateSelection(editor, range),
  );
  addIcon("Copy", "clippy", "block-selection-copy", () =>
    copySelection(editor, range),
  );
  addIcon("Move up (⌥⇧↑)", "arrow-up", "block-selection-up", () => {
    moveSelectedBlocks(editor, -1);
  });
  addIcon("Move down (⌥⇧↓)", "arrow-down", "block-selection-down", () => {
    moveSelectedBlocks(editor, 1);
  });
  const del = createButton({
    label: "Delete",
    iconStart: "trash",
    variant: "danger",
    size: "sm",
    extraClass: "ui-button-ghost",
    onClick: () => deleteSelection(editor, range),
  });
  del.dataset.testid = "block-selection-delete";
  keepFocus(del);
  bar.appendChild(del);
}

function positionBar(
  bar: HTMLElement,
  view: EditorView,
  range: SelectedBlocks,
): void {
  const dom = view.nodeDOM(range.fromPos);
  const rect = dom instanceof Element ? dom.getBoundingClientRect() : null;
  if (!rect) return;
  const left = Math.min(
    Math.max(rect.left, 8),
    Math.max(8, window.innerWidth - 420),
  );
  bar.style.left = `${left}px`;
  bar.style.top = `${Math.max(8, rect.top - 46)}px`;
}

export const BlockSelection = Extension.create({
  name: "blockSelection",
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin<BlockSelectionState | null>({
        key: blockSelectionKey,
        state: {
          init: () => null,
          apply(tr, value) {
            const meta = tr.getMeta(blockSelectionKey) as
              { set?: BlockSelectionState; clear?: boolean } | undefined;
            if (meta?.clear) return null;
            if (meta?.set) return { ...meta.set };
            if (!value) return null;
            if (tr.docChanged) {
              const anchorPos = tr.mapping.map(value.anchorPos, 0);
              const headPos = tr.mapping.map(value.headPos, 0);
              const starts = new Set(topBlocks(tr.doc).map((b) => b.pos));
              if (!starts.has(anchorPos) || !starts.has(headPos)) return null;
              return { anchorPos, headPos };
            }
            if (tr.selectionSet) return null;
            return value;
          },
        },
        props: {
          decorations: (state) => buildBlockSelectionDecorations(state),
          handleKeyDown: (view, event) => {
            const active = blockSelectionKey.getState(view.state);
            const mod = event.metaKey || event.ctrlKey;
            if (
              event.key === "Escape" &&
              !event.shiftKey &&
              !event.altKey &&
              !mod
            ) {
              if (active) {
                view.dispatch(
                  view.state.tr.setMeta(blockSelectionKey, { clear: true }),
                );
                return true;
              }
              if (view.state.selection.empty) {
                const pos = currentBlockPos(view.state);
                if (pos === null) return false;
                view.dispatch(
                  view.state.tr.setMeta(blockSelectionKey, {
                    set: { anchorPos: pos, headPos: pos },
                  }),
                );
                return true;
              }
              return false;
            }
            if (!active) return false;
            const range = selectedBlocks(view.state);
            if (!range) return false;
            if (
              event.shiftKey &&
              !event.altKey &&
              !mod &&
              (event.key === "ArrowUp" || event.key === "ArrowDown")
            ) {
              const blocks = topBlocks(view.state.doc);
              const sel = blockSelectionKey.getState(view.state)!;
              const headIndex = blocks.findIndex((b) => b.pos === sel.headPos);
              const next =
                blocks[headIndex + (event.key === "ArrowDown" ? 1 : -1)];
              if (!next) return true;
              view.dispatch(
                view.state.tr.setMeta(blockSelectionKey, {
                  set: { anchorPos: sel.anchorPos, headPos: next.pos },
                }),
              );
              return true;
            }
            if (
              event.altKey &&
              event.shiftKey &&
              !mod &&
              (event.key === "ArrowUp" || event.key === "ArrowDown")
            ) {
              moveSelectedBlocks(editor, event.key === "ArrowDown" ? 1 : -1);
              return true;
            }
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.altKey &&
              !mod
            ) {
              const first = range.blocks[0];
              if (!first) return false;
              view.dispatch(
                view.state.tr
                  .setSelection(selectionAtBlock(view.state, first))
                  .setMeta(blockSelectionKey, { clear: true }),
              );
              return true;
            }
            if (
              (event.key === "Backspace" || event.key === "Delete") &&
              !event.shiftKey &&
              !event.altKey &&
              !mod
            ) {
              deleteSelection(editor, range);
              return true;
            }
            return false;
          },
        },
        view: (view) => {
          let bar: HTMLElement | null = null;
          let lastKey = "";
          const update = (): void => {
            const range = selectedBlocks(view.state);
            if (!range) {
              bar?.remove();
              bar = null;
              lastKey = "";
              return;
            }
            const key = `${range.fromPos}:${range.toPos}:${range.blocks.length}`;
            if (!bar) {
              bar = document.createElement("div");
              bar.className = "block-selection-bar";
              bar.setAttribute("role", "toolbar");
              bar.setAttribute("aria-label", "Selected blocks");
              bar.dataset.testid = "block-selection-bar";
              document.body.appendChild(bar);
              applyThemeScope(bar, view.dom);
            }
            if (key !== lastKey) {
              lastKey = key;
              createBar(editor, range, bar);
            }
            positionBar(bar, view, range);
          };
          const onScroll = () => update();
          window.addEventListener("scroll", onScroll, true);
          window.addEventListener("resize", onScroll);
          update();
          return {
            update: () => update(),
            destroy: () => {
              window.removeEventListener("scroll", onScroll, true);
              window.removeEventListener("resize", onScroll);
              bar?.remove();
              bar = null;
            },
          };
        },
      }),
    ];
  },
});

export const plugin: TipTapPlugin = {
  name: "blockSelection",
  build(_ctx) {
    return BlockSelection;
  },
};
