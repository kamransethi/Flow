/**
 * Review tab of the Inspector (spec 203): lists every review comment in
 * document order from the live ProseMirror document, with Jump, Edit and
 * Resolve actions and the Copy agent prompt button. Never writes to the file.
 */

import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import { registerEditorFeature } from "../core/featureRegistry";
import { registerInspectorTab } from "../core/inspectorTabs";
import { createBadge, createButton } from "../core/uiDomButtons";
import { createEmptyState } from "../core/uiDomFields";
import { runEditorCommand } from "../core/editorCommands";
import { getCurrentDocumentPath } from "../core/documentPath";
import { copyToClipboard } from "../utils/clipboardUtils";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import {
  buildReviewHandoffPrompt,
  parseObsidianComments,
  stripObsidianComments,
} from "../../shared/reviewComments";

const COMMENT_NODES = new Set([
  "obsidianCommentInline",
  "obsidianCommentBlock",
]);

let currentEditor: () => Editor | null = () => null;
let activeRefresh: (() => void) | null = null;

registerEditorFeature("reviewTab", {
  onInit(editor, ctx) {
    currentEditor = ctx.getEditor;
    const refresh = () => activeRefresh?.();
    editor.on("transaction", refresh);
    return () => {
      editor.off("transaction", refresh);
      currentEditor = () => null;
      activeRefresh = null;
    };
  },
});

interface ReviewCardData {
  pos: number;
  kind: "inline" | "block";
  author: string;
  text: string;
  context: string;
}

interface TopBlock {
  pos: number;
  size: number;
  node: PMNode;
}

function topBlocks(doc: PMNode): TopBlock[] {
  const blocks: TopBlock[] = [];
  doc.forEach((node, offset) => {
    // ProseMirror top-level child pos is offset + 1 (position before node).
    blocks.push({ pos: offset + 1, size: node.nodeSize, node });
  });
  return blocks;
}

function excerpt(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, 120);
}

export function listReviewCards(editor: Editor): ReviewCardData[] {
  const doc = editor.state.doc;
  const blocks = topBlocks(doc);
  const cards: ReviewCardData[] = [];
  doc.descendants((node, pos) => {
    if (!COMMENT_NODES.has(node.type.name)) return true;
    const raw = node.textContent;
    const parsed = parseObsidianComments(raw)[0];
    if (!parsed || !parsed.author || !parsed.text) return false;
    let context = "";
    if (node.type.name === "obsidianCommentBlock") {
      const index = blocks.findIndex(
        (block) => block.pos <= pos && pos < block.pos + block.size,
      );
      const prev = index > 0 ? blocks[index - 1] : null;
      if (prev) context = excerpt(stripObsidianComments(prev.node.textContent));
    } else {
      const block = blocks.find(
        (candidate) =>
          candidate.pos <= pos && pos < candidate.pos + candidate.size,
      );
      if (block) {
        context = excerpt(stripObsidianComments(block.node.textContent));
      }
    }
    cards.push({
      pos,
      kind: parsed.kind,
      author: parsed.author,
      text: parsed.text,
      context,
    });
    return false;
  });
  return cards;
}

function notify(message: string): void {
  postTypedMessage(MessageType.SHOW_STATUS, { message, durationMs: 3500 });
}

function selectCommentPosition(editor: Editor, pos: number): void {
  const node = editor.state.doc.nodeAt(pos);
  if (!node) return;
  editor.view.dispatch(
    editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)),
  );
  const dom = editor.view.nodeDOM(pos);
  if (dom instanceof HTMLElement && typeof dom.scrollIntoView === "function") {
    dom.scrollIntoView({ block: "center" });
  }
}

export function mountReviewTab(
  container: HTMLElement,
  getEditor: () => Editor | null,
): { dispose(): void; refresh(): void } {
  container.classList.add("ui-review");
  const toolbar = document.createElement("div");
  toolbar.className = "ui-review-toolbar";

  const countBadge = createBadge("0", { size: "sm" });
  countBadge.classList.add("ui-review-count");
  const copyButton = createButton({
    label: "Copy agent prompt",
    variant: "secondary",
    size: "sm",
    iconStart: "clippy",
    onClick: () => {
      void copyToClipboard(
        buildReviewHandoffPrompt(getCurrentDocumentPath()),
      ).then((copied) =>
        notify(
          copied
            ? "Copied review comment prompt"
            : "Could not copy the review comment prompt",
        ),
      );
    },
  });
  toolbar.append(countBadge, copyButton);

  const empty = createEmptyState({
    icon: "comment",
    title: "No review comments",
    description:
      "Add a review comment from a selection or a block to leave feedback in the document.",
  });
  empty.hidden = true;

  const list = document.createElement("div");
  list.className = "ui-review-list";
  container.append(toolbar, empty, list);

  const render = (): void => {
    const editor = getEditor();
    const cards = editor ? listReviewCards(editor) : [];
    countBadge.textContent = String(cards.length);
    countBadge.setAttribute(
      "aria-label",
      `${cards.length} review comment${cards.length === 1 ? "" : "s"}`,
    );
    const isEmpty = cards.length === 0;
    empty.hidden = !isEmpty;
    list.hidden = isEmpty;
    list.replaceChildren();
    if (!editor || isEmpty) return;

    cards.forEach((card, index) => {
      const item = document.createElement("article");
      item.className = "ui-review-card";
      item.dataset.commentKind = card.kind;
      const livePos = (): number | undefined =>
        listReviewCards(editor)[index]?.pos;

      const author = document.createElement("div");
      author.className = "ui-review-card-author";
      author.textContent = card.author;
      const text = document.createElement("div");
      text.className = "ui-review-card-text";
      text.textContent = card.text;
      const context = document.createElement("div");
      context.className = "ui-review-card-context";
      context.dataset.kind = "hint";
      context.title = "Surrounding text (hint)";
      context.textContent = card.context;
      if (!card.context) context.hidden = true;

      const actions = document.createElement("div");
      actions.className = "ui-review-card-actions";
      const jump = createButton({
        label: "Jump",
        variant: "ghost",
        size: "sm",
        onClick: () => {
          const current = getEditor();
          const pos = livePos();
          if (current && pos !== undefined) selectCommentPosition(current, pos);
        },
      });
      const edit = createButton({
        label: "Edit",
        variant: "ghost",
        size: "sm",
        onClick: () => {
          const current = getEditor();
          const pos = livePos();
          if (!current || pos === undefined) return;
          selectCommentPosition(current, pos);
          runEditorCommand("reviewComment.edit", current);
        },
      });
      const resolve = createButton({
        label: "Resolve",
        variant: "danger",
        iconStart: "trash",
        size: "sm",
        onClick: () => {
          const current = getEditor();
          const pos = livePos();
          if (!current || pos === undefined) return;
          selectCommentPosition(current, pos);
          runEditorCommand("reviewComment.resolve", current);
          render();
        },
      });
      actions.append(jump, edit, resolve);

      item.append(author, text, context, actions);
      list.appendChild(item);
    });
  };

  render();
  activeRefresh = render;
  return {
    refresh: render,
    dispose() {
      if (activeRefresh === render) activeRefresh = null;
      container.replaceChildren();
      container.classList.remove("ui-review");
    },
  };
}

registerInspectorTab({
  id: "review",
  label: "Review",
  icon: "comment",
  order: 45,
  mount: (container) => mountReviewTab(container, () => currentEditor()),
});
