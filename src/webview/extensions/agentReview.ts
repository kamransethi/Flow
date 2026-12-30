/**
 * agentReview.ts — the agent edit review plugin (spec 142, ADR 0016):
 * decorates the blocks an external write changed, added or removed, and
 * offers Accept / Revert per block (hover, focus, keyboard).
 *
 * Decorations only (node, inline, widget): nothing here is in the schema, so
 * nothing reaches the saved Markdown (AC 4). Items and transactions:
 * core/agentReviewModel.ts. The review bar and save wiring:
 * core/agentReviewController.ts, which watches this plugin's transactions.
 *
 * Keys while a review is open: F7 / Shift+F7 move between changes (wrapping),
 * Alt+Enter accepts and Alt+Backspace reverts the focused change, then focus
 * moves to the next one (AC 14). The caret stays in the editor.
 */

import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import {
  Plugin,
  TextSelection,
  type EditorState,
  type Transaction,
} from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import type { TipTapPlugin } from "../core/tipTapPlugin";
import { createButton } from "../core/uiDomButtons";
import { diffWords } from "../core/agentReviewDiff";
import {
  CANT_REVERT_REASON,
  EMPTY_REVIEW,
  acceptTr,
  agentReviewKey,
  applyReviewTransaction,
  getReviewState,
  isEditedByUser,
  pendingItems,
  revertTr,
  setReviewBlockSerializer,
  useMineTr,
  type ReviewItem,
} from "../core/agentReviewModel";

const KIND_LABEL: Record<ReviewItem["kind"], string> = {
  added: "Added",
  removed: "Removed",
  changed: "Changed",
  conflict: "Conflict",
};

// ── Commands (also used by the controller and the widgets) ──────────────────

function run(view: EditorView, tr: Transaction | null): boolean {
  if (!tr) return false;
  view.dispatch(tr);
  return true;
}

/** The focused change, else the one holding the caret. */
export function targetItem(state: EditorState): ReviewItem | null {
  const items = pendingItems(state);
  const { focusedId } = getReviewState(state);
  const focused = items.find((i) => i.id === focusedId);
  if (focused) return focused;
  const head = state.selection.head;
  return items.find((i) => head >= i.from && head <= i.to) ?? null;
}

export function focusChange(view: EditorView, dir: 1 | -1): boolean {
  const items = pendingItems(view.state).sort((a, b) => a.from - b.from);
  if (items.length === 0) return false;
  const current = targetItem(view.state);
  let next: ReviewItem;
  if (current) {
    const idx = items.findIndex((i) => i.id === current.id);
    next = items[(idx + dir + items.length) % items.length];
  } else {
    const head = view.state.selection.head;
    next =
      dir === 1
        ? (items.find((i) => i.from > head) ?? items[0])
        : ([...items].reverse().find((i) => i.to < head) ??
          items[items.length - 1]);
  }
  const { doc } = view.state;
  const inside = Math.min(
    next.from + (next.from < next.to ? 1 : 0),
    doc.content.size,
  );
  const tr = view.state.tr
    .setSelection(TextSelection.near(doc.resolve(inside)))
    .setMeta(agentReviewKey, { action: "focus", focusedId: next.id })
    .setMeta("addToHistory", false)
    .scrollIntoView();
  view.dispatch(tr);
  return true;
}

export function acceptChange(view: EditorView, id: number): boolean {
  return run(view, acceptTr(view.state, [id]));
}

export function revertChange(view: EditorView, id: number): boolean {
  return run(view, revertTr(view.state, [id]));
}

export function useMine(view: EditorView, id: number): boolean {
  return run(view, useMineTr(view.state, id));
}

/** Resolve a conflict with the agent's version. */
export function useAgents(view: EditorView, id: number): boolean {
  return run(view, revertTr(view.state, [id]));
}

/**
 * Alt+Enter / Alt+Backspace act on the change F7 focused only, so Option+
 * Backspace keeps deleting a word while the caret merely sits in a change.
 * A refused action (an edited block) does not eat the key.
 */
function actOnFocused(view: EditorView, act: "accept" | "revert"): boolean {
  const { focusedId } = getReviewState(view.state);
  const target = pendingItems(view.state).find((i) => i.id === focusedId);
  if (!target) return false;
  let done: boolean;
  if (act === "accept") {
    done =
      target.kind === "conflict"
        ? useMine(view, target.id)
        : acceptChange(view, target.id);
  } else {
    done =
      target.kind === "conflict"
        ? useAgents(view, target.id)
        : revertChange(view, target.id);
  }
  if (done && pendingItems(view.state).length > 0) focusChange(view, 1);
  return done;
}

// ── Decorations ──────────────────────────────────────────────────────────────

/** Position of the text offset `offset` inside the node at `pos`. */
function textPositions(node: PMNode, pos: number): (offset: number) => number {
  const runs: Array<{ start: number; pos: number; len: number }> = [];
  let acc = 0;
  node.descendants((child, childPos) => {
    if (child.isText && child.text) {
      runs.push({
        start: acc,
        pos: pos + 1 + childPos,
        len: child.text.length,
      });
      acc += child.text.length;
    }
    return true;
  });
  return (offset) => {
    for (const r of runs) {
      if (offset <= r.start + r.len)
        return r.pos + Math.max(0, offset - r.start);
    }
    const last = runs[runs.length - 1];
    return last ? last.pos + last.len : pos + 1;
  };
}

function wordDecorations(
  it: ReviewItem,
  doc: PMNode,
  decos: Decoration[],
): void {
  if (it.before.childCount !== 1 || it.from >= it.to) return;
  const node = doc.nodeAt(it.from);
  if (!node || node.nodeSize !== it.to - it.from) return;
  const beforeText = it.before.firstChild?.textContent ?? "";
  const afterText = node.textContent;
  if (!beforeText && !afterText) return;
  const at = textPositions(node, it.from);
  let offset = 0;
  for (const seg of diffWords(beforeText, afterText)) {
    if (seg.type === "removed") {
      const text = seg.text;
      decos.push(
        Decoration.widget(
          at(offset),
          () => {
            const del = document.createElement("del");
            del.className = "agent-review-del";
            del.textContent = text;
            return del;
          },
          {
            side: -1,
            ignoreSelection: true,
            key: `del-${it.id}-${offset}-${text}`,
          },
        ),
      );
      continue;
    }
    const end = offset + seg.text.length;
    if (seg.type === "added" && seg.text.trim()) {
      decos.push(
        Decoration.inline(at(offset), at(end), { class: "agent-review-ins" }),
      );
    }
    offset = end;
  }
}

function keepFocus(el: HTMLElement): void {
  // Buttons act without taking focus: the caret stays in the editor.
  el.addEventListener("mousedown", (e) => e.preventDefault());
}

function controls(view: EditorView, it: ReviewItem): HTMLElement {
  const bar = document.createElement("div");
  bar.className = "agent-review-ctl-bar";
  const label = document.createElement("span");
  label.className = "agent-review-label";
  label.textContent = KIND_LABEL[it.kind];
  bar.append(label);
  const add = (
    text: string,
    onClick: () => void,
    opts: {
      disabled?: string;
      testId: string;
      danger?: boolean;
      icon?: string;
    },
  ) => {
    const button = createButton({
      label: text,
      variant: opts.danger ? "danger" : "ghost",
      iconStart: opts.icon,
      size: "sm",
      disabled: Boolean(opts.disabled),
      disabledReason: opts.disabled,
      hintId: opts.disabled ? `agent-review-hint-${it.id}` : undefined,
      title: opts.disabled,
      onClick: () => onClick(),
    });
    button.dataset.testid = opts.testId;
    keepFocus(button);
    bar.append(button);
  };
  if (it.kind === "conflict") {
    add("Use mine", () => useMine(view, it.id), {
      testId: "agent-review-use-mine",
    });
    add("Use agent's", () => useAgents(view, it.id), {
      testId: "agent-review-use-agents",
    });
    return bar;
  }
  add("Accept", () => acceptChange(view, it.id), {
    testId: "agent-review-accept",
  });
  add("Revert", () => revertChange(view, it.id), {
    danger: true,
    icon: "arrow-counter-clockwise",
    testId: "agent-review-revert",
    disabled: isEditedByUser(view.state.doc, it)
      ? CANT_REVERT_REASON
      : undefined,
  });
  return bar;
}

function controlWidget(
  it: ReviewItem,
  focused: boolean,
  edited: boolean,
): Decoration {
  return Decoration.widget(
    it.from,
    (view) => {
      const wrap = document.createElement("div");
      wrap.className = `agent-review-ctl${focused ? " is-focused" : ""}`;
      wrap.dataset.reviewId = String(it.id);
      wrap.contentEditable = "false";
      wrap.append(controls(view, it));
      return wrap;
    },
    {
      side: -1,
      ignoreSelection: true,
      stopEvent: () => true,
      key: `ctl-${it.id}-${focused ? 1 : 0}-${edited ? 1 : 0}`,
    },
  );
}

function removedWidget(it: ReviewItem, focused: boolean): Decoration {
  return Decoration.widget(
    it.from,
    (view) => {
      const ghost = document.createElement("div");
      ghost.className = `agent-review-removed${focused ? " is-focused" : ""}`;
      ghost.dataset.reviewId = String(it.id);
      ghost.dataset.testid = "agent-review-removed";
      ghost.contentEditable = "false";
      const text = document.createElement("s");
      text.className = "agent-review-removed-text";
      text.textContent =
        it.before.textBetween(0, it.before.size, " ", " ") ||
        KIND_LABEL.removed;
      const hint = document.createElement("span");
      hint.className = "agent-review-hint";
      const n = it.before.childCount;
      hint.textContent = ` · ${n} ${n === 1 ? "block" : "blocks"}`;
      ghost.append(controls(view, it), text, hint);
      return ghost;
    },
    {
      side: -1,
      ignoreSelection: true,
      stopEvent: () => true,
      key: `rm-${it.id}-${focused ? 1 : 0}`,
    },
  );
}

function conflictWidget(it: ReviewItem, focused: boolean): Decoration {
  return Decoration.widget(
    it.to,
    (view) => {
      const box = document.createElement("div");
      box.className = `agent-review-theirs${focused ? " is-focused" : ""}`;
      box.dataset.reviewId = String(it.id);
      box.dataset.testid = "agent-review-conflict";
      box.contentEditable = "false";
      const label = document.createElement("div");
      label.className = "agent-review-hint agent-review-agent-label";
      label.textContent = "Agent's";
      const text = document.createElement("p");
      text.className = "agent-review-theirs-text";
      text.textContent = it.before.textBetween(0, it.before.size, "\n", " ");
      box.append(label, text, controls(view, it));
      return box;
    },
    {
      side: -1,
      ignoreSelection: true,
      stopEvent: () => true,
      key: `cf-${it.id}-${focused ? 1 : 0}`,
    },
  );
}

let lastBuild: {
  doc: PMNode;
  items: ReturnType<typeof getReviewState>["items"];
  focusedId: number | null;
  set: DecorationSet;
} | null = null;

/** Memoized on (doc, review state): selection and meta-only transactions reuse it. */
export function buildReviewDecorations(state: EditorState): DecorationSet {
  const review = getReviewState(state);
  if (
    lastBuild &&
    lastBuild.doc === state.doc &&
    lastBuild.items === review.items &&
    lastBuild.focusedId === review.focusedId
  )
    return lastBuild.set;
  const set = computeReviewDecorations(state);
  lastBuild = {
    doc: state.doc,
    items: review.items,
    focusedId: review.focusedId,
    set,
  };
  return set;
}

function computeReviewDecorations(state: EditorState): DecorationSet {
  const { items, focusedId } = getReviewState(state);
  const { doc } = state;
  const decos: Decoration[] = [];
  for (const it of items) {
    if (it.status !== "pending") continue;
    if (it.to > doc.content.size) continue;
    const focused = it.id === focusedId;
    if (it.kind === "removed") {
      decos.push(removedWidget(it, focused));
      continue;
    }
    const cls = `agent-review-block agent-review-${it.kind}${focused ? " is-focused" : ""}`;
    doc.nodesBetween(it.from, it.to, (node, pos) => {
      if (pos >= it.from && pos + node.nodeSize <= it.to) {
        decos.push(
          Decoration.node(pos, pos + node.nodeSize, {
            class: cls,
            "data-review-id": String(it.id),
          }),
        );
      }
      return false;
    });
    if (it.kind === "conflict") {
      decos.push(conflictWidget(it, focused));
      continue;
    }
    decos.push(controlWidget(it, focused, isEditedByUser(doc, it)));
    if (it.kind === "changed") wordDecorations(it, doc, decos);
  }
  return DecorationSet.create(doc, decos);
}

// ── Extension ────────────────────────────────────────────────────────────────

function onKey(view: EditorView, event: KeyboardEvent): boolean {
  if (pendingItems(view.state).length === 0) return false;
  if (event.key === "F7" && !event.altKey && !event.metaKey && !event.ctrlKey) {
    return focusChange(view, event.shiftKey ? -1 : 1);
  }
  if (!event.altKey || event.metaKey || event.ctrlKey || event.shiftKey)
    return false;
  if (event.key === "Enter") return actOnFocused(view, "accept");
  if (event.key === "Backspace") return actOnFocused(view, "revert");
  return false;
}

export const AgentReview = Extension.create({
  name: "agentReview",
  // Ahead of the command keymaps: while a change is focused, Alt+Enter
  // accepts it rather than opening block properties.
  priority: 1000,
  onCreate() {
    const manager = (
      this.editor as unknown as {
        markdown?: { serialize(json: unknown): string };
      }
    ).markdown;
    if (!manager) return;
    setReviewBlockSerializer((node) =>
      manager.serialize({ type: "doc", content: [node.toJSON()] }),
    );
  },
  onDestroy() {
    setReviewBlockSerializer(null);
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: agentReviewKey,
        state: {
          init: () => EMPTY_REVIEW,
          apply: (tr, value, _old, newState) =>
            applyReviewTransaction(tr, value, newState),
        },
        props: {
          decorations: (state) =>
            getReviewState(state).items.length
              ? buildReviewDecorations(state)
              : DecorationSet.empty,
          handleKeyDown: onKey,
        },
      }),
    ];
  },
});

export const plugin: TipTapPlugin = {
  name: "agentReview",
  build() {
    return AgentReview;
  },
};
