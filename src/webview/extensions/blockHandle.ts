import type { AnyExtension, Editor } from "@tiptap/core";
import DragHandle from "@tiptap/extension-drag-handle";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import {
  findTopLevelBlock,
  prepareInsertionPoint,
  selectBlockAt,
} from "../core/blockHandleActions";
import { openBlockMenu } from "../core/blockMenu";
import type { TipTapPlugin } from "../core/tipTapPlugin";
import { createBlockHandleElement } from "../core/uiDomBlockMenu";

/** Set on the editor's host while a mouse selection is being dragged out. */
const SUPPRESSED_CLASS = "ui-block-handle-suppressed";

/**
 * The margin handle shown beside the hovered top-level block: a "+" that opens
 * the block menu below the block, and a grip that drags the block or, on a
 * click, opens its option menu. Hover tracking, drag and drop, and hiding on
 * typing, on leaving the editor and when the editor is read-only come from
 * `@tiptap/extension-drag-handle`; this adds the two menus.
 */
export function createBlockHandleExtension(): AnyExtension {
  let editor: Editor | null = null;
  let hovered: ProseMirrorNode | null = null;
  let teardown: (() => void) | null = null;

  /** Runs `open` with the handle held visible, and releases it when done. */
  const withHandleLocked = (
    ed: Editor,
    open: (release: () => void) => void,
  ): void => {
    ed.commands.lockDragHandle();
    open(() => {
      ed.commands.unlockDragHandle();
      if (!ed.isDestroyed) {
        ed.view.dispatch(ed.state.tr.setMeta("hideDragHandle", true));
      }
    });
  };

  const hoveredBlock = (ed: Editor) =>
    hovered ? findTopLevelBlock(ed, hovered, -1) : null;

  const openInsertMenu = (anchor: HTMLElement): void => {
    const ed = editor;
    const block = ed && hoveredBlock(ed);
    if (!ed || !block) return;
    withHandleLocked(ed, (release) => {
      openBlockMenu({
        editor: ed,
        anchor,
        surface: "blockMenu",
        beforeRun: () => prepareInsertionPoint(ed, block.pos),
        onClose: release,
      });
    });
  };

  const openOptionsMenu = (anchor: HTMLElement): void => {
    const ed = editor;
    const block = ed && hoveredBlock(ed);
    if (!ed || !block) return;
    withHandleLocked(ed, (release) => {
      selectBlockAt(ed, block.pos);
      openBlockMenu({
        editor: ed,
        anchor,
        surface: "blockHandle",
        onClose: release,
      });
    });
  };

  return DragHandle.extend({
    addProseMirrorPlugins() {
      editor = this.editor;
      return this.parent?.() ?? [];
    },
    onCreate() {
      const host = this.editor.view.dom.parentElement;
      if (!host) return;
      const suppress = (e: MouseEvent) => {
        if (e.button !== 0) return;
        host.classList.add(SUPPRESSED_CLASS);
        document.addEventListener("mouseup", release, { once: true });
      };
      const release = () => host.classList.remove(SUPPRESSED_CLASS);
      this.editor.view.dom.addEventListener("mousedown", suppress);
      teardown = () => {
        this.editor.view.dom.removeEventListener("mousedown", suppress);
        document.removeEventListener("mouseup", release);
        release();
      };
    },
    onDestroy() {
      teardown?.();
      teardown = null;
      editor = null;
      hovered = null;
    },
  }).configure({
    render: () => {
      const handle = createBlockHandleElement({
        addLabel: "Add block",
        gripLabel: "Drag to move, click for options",
        onAdd: openInsertMenu,
        onGrip: openOptionsMenu,
      });
      // The extension shows the handle only after the first hover, but starts
      // it visible at the top-left, where it would swallow that first hover.
      handle.style.visibility = "hidden";
      handle.style.pointerEvents = "none";
      return handle;
    },
    // The pointer leaves the editor on its way to the handle and reports no
    // node; keep the last hovered block so the click still has a target.
    onNodeChange: ({ node }) => {
      if (node) hovered = node;
    },
  });
}

export const plugin: TipTapPlugin = {
  name: "blockHandle",
  build() {
    return createBlockHandleExtension();
  },
};
