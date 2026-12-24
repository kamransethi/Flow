/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import { Extension } from "@tiptap/core";
import { Plugin, NodeSelection, TextSelection } from "@tiptap/pm/state";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

// ── Helpers ──────────────────────────────────────────────────────────────────

function isImageNode(
  node: { type?: { name?: string } } | null | undefined,
): boolean {
  return node?.type?.name === "image";
}

function isInsideBlock(selection: {
  type?: string;
  $from?: { parent?: { type?: { name?: string } } };
}): boolean {
  // GapCursor inside a paragraph means the gap is inside a block (invalid for image Enter)
  return (
    selection.type === "gapcursor" &&
    selection.$from?.parent?.type?.name === "paragraph"
  );
}

/**
 * Duck-typed NodeSelection check — avoids instanceof breakage when modules are
 * reloaded in tests (jest.resetModules creates a separate class identity).
 */
function isNodeSelection(sel: unknown): sel is {
  node: { type: { name: string }; nodeSize: number };
  from: number;
  to: number;
} {
  if (!sel || typeof sel !== "object") return false;
  const s = sel as Record<string, unknown>;
  return (
    (s.constructor != null &&
      (s.constructor as { name?: string }).name === "NodeSelection") ||
    (typeof s.node === "object" &&
      s.node !== null &&
      typeof s.from === "number")
  );
}

/**
 * Duck-typed TextSelection check.
 */
function isTextSelection(sel: unknown): sel is {
  empty: boolean;
  $from: {
    nodeBefore?: unknown;
    nodeAfter?: unknown;
    parentOffset: number;
    parent: { content: { size: number } };
    before: () => number;
    after: () => number;
  };
} {
  if (!sel || typeof sel !== "object") return false;
  const s = sel as Record<string, unknown>;
  return (
    typeof s.$from === "object" &&
    s.$from !== null &&
    typeof s.empty === "boolean" &&
    (s.constructor as { name?: string })?.name !== "NodeSelection"
  );
}

/**
 * Enter on a selected image (review T-12): an empty paragraph after it, with
 * the caret inside. The image is usually inline, in a paragraph of its own:
 * the paragraph goes after that paragraph, or the paragraph is split right
 * after the image when more content follows. A block-level image gets the
 * paragraph straight after it.
 */
function paragraphAfterSelectedImage(
  state: EditorState,
  selection: { from: number; to: number },
): Transaction {
  const { tr, schema } = state;
  const $from = state.doc.resolve(selection.from);
  if ($from.parent.isTextblock) {
    if (selection.to === $from.end()) {
      const insertPos = $from.after();
      tr.insert(insertPos, schema.nodes.paragraph.create());
      tr.setSelection(TextSelection.create(tr.doc, insertPos + 1));
    } else {
      tr.split(selection.to);
      tr.setSelection(TextSelection.create(tr.doc, selection.to + 2));
    }
  } else {
    tr.insert(selection.to, schema.nodes.paragraph.create());
    tr.setSelection(TextSelection.create(tr.doc, selection.to + 1));
  }
  return tr.scrollIntoView();
}

// ── Main extension ────────────────────────────────────────────────────────────

export const ImageBoundaryNav = Extension.create({
  name: "imageBoundaryNav",

  // Ahead of the core keymap, whose Enter (splitBlock) would otherwise
  // replace a selected image instead of adding a paragraph after it.
  priority: 101,

  addProseMirrorPlugins() {
    const editor = this.editor;

    return [
      new Plugin({
        // Decoration state: highlight image when it has NodeSelection
        state: {
          init(_config: unknown, rawState: unknown) {
            const state = rawState as { doc: unknown; selection: unknown };
            const selection = state.selection;
            if (isNodeSelection(selection) && isImageNode(selection.node)) {
              const { from } = selection;
              const node = selection.node;
              const decorations = DecorationSet.create(
                state.doc as Parameters<typeof DecorationSet.create>[0],
                [
                  Decoration.node(from, from + node.nodeSize, {
                    class: "image-node-selected",
                  }),
                ],
              );
              return { decorations };
            }
            return DecorationSet.empty;
          },
          apply(_tr: unknown, value: unknown) {
            return value;
          },
        },

        props: {
          handleKeyDown(view, event: KeyboardEvent) {
            const { state } = view;
            const { selection } = state;
            const key = event.key;

            // Ignore events from image menu buttons (resize handle, action buttons)
            const target = event.target as HTMLElement | null;
            if (
              target instanceof HTMLElement &&
              target.classList.contains("image-menu-button")
            ) {
              return false;
            }

            // ── Arrow navigation for selected image ───────────────────────
            if (isNodeSelection(selection) && isImageNode(selection.node)) {
              if (key === "ArrowRight") {
                event.preventDefault();
                event.stopPropagation();
                editor.commands.setTextSelection(selection.to);
                return true;
              }
              if (key === "ArrowLeft") {
                event.preventDefault();
                event.stopPropagation();
                editor.commands.setTextSelection(selection.from);
                return true;
              }

              // Enter on NodeSelection of an image: insert paragraph after image
              if (key === "Enter") {
                event.preventDefault();
                view.dispatch(paragraphAfterSelectedImage(state, selection));
                return true;
              }
            }

            if (key !== "Enter") return false;

            // ── GapCursor beside an image block ───────────────────────────
            // Check if selection type name is gapcursor
            const selectionTypeName = (selection as { type?: string }).type;
            if (
              selectionTypeName === "gapcursor" ||
              selection.constructor?.name === "GapCursor"
            ) {
              // Don't intercept GapCursor inside a paragraph (invalid)
              if (
                isInsideBlock(
                  selection as {
                    type?: string;
                    $from?: { parent?: { type?: { name?: string } } };
                  },
                )
              ) {
                return false;
              }
              const $from = (
                selection as {
                  $from?: {
                    nodeBefore?: { type?: { name?: string } };
                    nodeAfter?: { type?: { name?: string } };
                  };
                }
              ).$from;
              if (!$from) return false;

              const nodeBefore = $from.nodeBefore;
              const nodeAfter = $from.nodeAfter;

              if (isImageNode(nodeBefore) || isImageNode(nodeAfter)) {
                event.preventDefault();
                const pos =
                  (selection as { head?: number; anchor?: number }).head ?? 0;
                const tr = state.tr
                  .insert(pos, state.schema.nodes.paragraph.create())
                  .setSelection(TextSelection.create(state.tr.doc, pos + 1))
                  .scrollIntoView();
                view.dispatch(tr);
                return true;
              }
              return false;
            }

            // ── TextSelection with caret next to an image ─────────────────
            if (isTextSelection(selection) && !selection.empty) {
              return false;
            }

            const $from = (
              selection as unknown as {
                $from?: { nodeBefore?: unknown; nodeAfter?: unknown };
              }
            ).$from;
            if (!$from) return false;

            // Check if caret is directly adjacent to an inline image
            const nodeBefore = $from.nodeBefore as
              { type?: { name?: string } } | null | undefined;
            const nodeAfter = $from.nodeAfter as
              { type?: { name?: string } } | null | undefined;

            if (isImageNode(nodeBefore) || isImageNode(nodeAfter)) {
              event.stopPropagation();
              event.preventDefault();
              return true;
            }

            return false;
          },
        },
      }),
    ];
  },

  addKeyboardShortcuts() {
    const selectAdjacentImage = (direction: "before" | "after"): boolean => {
      const { state, view } = this.editor;
      const { selection } = state;

      if (!selection.empty) return false;

      const { $from } = selection;
      const parent = $from.parent;
      if (parent.type.name !== "paragraph") return false;

      // For Backspace: prefer nodeBefore, fall back to nodeAfter (cursor right before image)
      // For Delete: prefer nodeAfter, fall back to nodeBefore (cursor right after image)
      const primary =
        direction === "after" ? $from.nodeAfter : $from.nodeBefore;
      const fallback =
        direction === "after" ? $from.nodeBefore : $from.nodeAfter;
      const adjNode = isImageNode(
        primary as { type?: { name?: string } } | null,
      )
        ? primary
        : isImageNode(fallback as { type?: { name?: string } } | null)
          ? fallback
          : null;
      if (!adjNode) return false;

      const isFromBefore = adjNode === $from.nodeAfter;
      const imagePos = isFromBefore
        ? $from.pos
        : $from.pos - (adjNode as { nodeSize: number }).nodeSize;
      view.dispatch(
        state.tr
          .setSelection(NodeSelection.create(state.doc, imagePos))
          .scrollIntoView(),
      );
      return true;
    };

    return {
      Delete: () => selectAdjacentImage("after"),
      Backspace: () => selectAdjacentImage("before"),
      Enter: () => {
        const { state, view } = this.editor;
        const { selection, schema } = state;

        if (!selection.empty) {
          return false;
        }

        const { $from } = selection;
        const parent = $from.parent;

        if (parent.type.name !== "paragraph") {
          return false;
        }

        const imageBefore = $from.nodeBefore?.type.name === "image";
        const imageAfter = $from.nodeAfter?.type.name === "image";

        if (!imageBefore && !imageAfter) {
          return false;
        }

        // Enter before an image at the very start of a block
        if ($from.parentOffset === 0 && imageAfter) {
          const pos = $from.before();
          const tr = state.tr.insert(pos, schema.nodes.paragraph.create());
          tr.setSelection(TextSelection.create(tr.doc, pos + 1));
          view.dispatch(tr.scrollIntoView());
          return true;
        }

        // Enter after an image at the very end of a block
        if ($from.parentOffset === parent.content.size && imageBefore) {
          const pos = $from.after();
          const tr = state.tr.insert(pos, schema.nodes.paragraph.create());
          tr.setSelection(TextSelection.create(tr.doc, pos + 1));
          view.dispatch(tr.scrollIntoView());
          return true;
        }

        // Enter in the middle of a paragraph adjacent to an image
        // Split the paragraph at the current cursor position
        const splitPos = $from.pos;
        const tr = state.tr.split(splitPos);
        tr.scrollIntoView();
        view.dispatch(tr);
        return true;
      },
    };
  },
});

import type { TipTapPlugin } from "../core/tipTapPlugin";

export const plugin: TipTapPlugin = {
  name: "imageBoundaryNav",
  build(_ctx) {
    return ImageBoundaryNav;
  },
};
