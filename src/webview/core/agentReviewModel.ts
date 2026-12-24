/**
 * agentReviewModel.ts — review items for the agent edit review (spec 142,
 * ADR 0016) and the transactions that accept, revert and resolve them. No
 * DOM: the plugin and its decorations live in extensions/agentReview.ts.
 *
 * An item covers a range of top-level blocks in the current document:
 * - `changed` / `added`: the agent's block(s); `before` is the snapshot's
 *   version (empty for added), `after` the agent's as applied;
 * - `removed`: an empty range where the snapshot's `before` block was;
 * - `conflict`: the user's block(s) (`after`) with the agent's alternative in
 *   `before`; an empty range (empty `after`) where the user deleted the
 *   block(s) the agent changed.
 *
 * Ranges are mapped through every transaction. A reverted item keeps its
 * range, so an Undo that brings the agent's text back makes it pending again.
 */

import type { Editor } from "@tiptap/core";
import { Fragment, type Node as PMNode } from "@tiptap/pm/model";
import {
  PluginKey,
  type EditorState,
  type Transaction,
} from "@tiptap/pm/state";
import type { Mapping } from "@tiptap/pm/transform";
import {
  diffBlockLists,
  mergeBlockLists,
  type MergeHunk,
} from "./agentReviewDiff";

export type ReviewItemKind = "added" | "removed" | "changed" | "conflict";
export type ReviewItemStatus = "pending" | "accepted" | "reverted";

export interface ReviewItem {
  id: number;
  kind: ReviewItemKind;
  status: ReviewItemStatus;
  from: number;
  to: number;
  before: Fragment;
  after: Fragment;
}

export interface AgentReviewState {
  items: ReviewItem[];
  focusedId: number | null;
}

export type AgentReviewAction =
  "start" | "accept" | "revert" | "resolve" | "focus" | "clear";

export interface AgentReviewMeta {
  action: AgentReviewAction;
  /** start: the new items. */
  items?: ReviewItem[];
  /** accept / revert / resolve: the items and their new status and range. */
  updates?: Array<Pick<ReviewItem, "id" | "status" | "from" | "to">>;
  /** focus: the focused item (null clears). */
  focusedId?: number | null;
}

export const agentReviewKey = new PluginKey<AgentReviewState>("agentReview");

export const EMPTY_REVIEW: AgentReviewState = { items: [], focusedId: null };

export const CANT_REVERT_REASON =
  "You edited this block after the agent. Use Open diff to compare.";

let nextId = 1;

// ── Block lists ──────────────────────────────────────────────────────────────

interface Block {
  node: PMNode;
  pos: number;
  key: string;
}

/** Attributes extensions regenerate on load (heading anchors, ids): not content. */
const VOLATILE_ATTRS = new Set([
  "id",
  "uid",
  "blockId",
  "data-id",
  "data-toc-id",
]);

function stableJson(node: PMNode): unknown {
  const json = node.toJSON() as Record<string, unknown>;
  const strip = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(strip);
    if (!value || typeof value !== "object") return value;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === "attrs" && v && typeof v === "object") {
        out.attrs = Object.fromEntries(
          Object.entries(v as Record<string, unknown>).filter(
            ([a]) => !VOLATILE_ATTRS.has(a),
          ),
        );
      } else {
        out[k] = strip(v);
      }
    }
    return out;
  };
  return strip(json);
}

/**
 * Block -> its saved Markdown, set by the review extension from the editor's
 * serializer. Two blocks are the same when they save the same, so attributes
 * extensions add after load (ids, anchors) never read as a change.
 */
let serializeBlock: ((node: PMNode) => string) | null = null;

export function setReviewBlockSerializer(
  fn: ((node: PMNode) => string) | null,
): void {
  serializeBlock = fn;
}

function blockKey(node: PMNode): string {
  if (serializeBlock) {
    try {
      return serializeBlock(node);
    } catch {
      // Fall back to the structural key below.
    }
  }
  return JSON.stringify(stableJson(node));
}

/** Content key of a fragment, ignoring regenerated ids. */
function fragmentKey(fragment: Fragment): string {
  const parts: string[] = [];
  fragment.forEach((node) => parts.push(blockKey(node)));
  return parts.join("\n");
}

/** Same content, ignoring regenerated ids. */
function sameContent(a: Fragment, b: Fragment): boolean {
  return a.eq(b) || fragmentKey(a) === fragmentKey(b);
}

/** Top-level blocks that carry content (empty paragraphs never serialise). */
function blocksOf(doc: PMNode): Block[] {
  const out: Block[] = [];
  doc.forEach((node, pos) => {
    if (node.type.name === "paragraph" && node.content.size === 0) return;
    out.push({ node, pos, key: blockKey(node) });
  });
  return out;
}

const sameKey = (a: Block, b: Block) => a.key === b.key;
const sameType = (a: Block, b: Block) => a.node.type === b.node.type;

/** Position before block `index`, or after the last block. */
function posAt(blocks: Block[], index: number, doc: PMNode): number {
  if (index < blocks.length) return blocks[index].pos;
  const last = blocks[blocks.length - 1];
  return last ? last.pos + last.node.nodeSize : doc.content.size;
}

function item(
  kind: ReviewItemKind,
  from: number,
  to: number,
  before: Fragment,
  after: Fragment,
): ReviewItem {
  return { id: nextId++, kind, status: "pending", from, to, before, after };
}

/** Items for the change from `snapshot` to `current` (AC 3). */
export function buildReviewItems(
  snapshot: PMNode,
  current: PMNode,
): ReviewItem[] {
  const before = blocksOf(snapshot);
  const after = blocksOf(current);
  return diffBlockLists(before, after, sameKey, sameType).map((c) => {
    if (c.kind === "removed") {
      const pos = posAt(after, c.afterIndex, current);
      return item(
        "removed",
        pos,
        pos,
        Fragment.from(before[c.beforeIndex].node),
        Fragment.empty,
      );
    }
    const block = after[c.afterIndex];
    const beforeFrag =
      c.kind === "changed"
        ? Fragment.from(before[c.beforeIndex].node)
        : Fragment.empty;
    return item(
      c.kind,
      block.pos,
      block.pos + block.node.nodeSize,
      beforeFrag,
      Fragment.from(block.node),
    );
  });
}

// ── Three-way merge ──────────────────────────────────────────────────────────

export interface MergePlan {
  /** Replacements on `mine`, in descending position order. */
  replacements: Array<{ from: number; to: number; nodes: PMNode[] }>;
  /** Items in the merged document. */
  items: ReviewItem[];
}

/**
 * Merge `theirs` into the current document (`mine`) against `base`.
 * Stretches only `theirs` changed are applied and become reviewable items;
 * stretches both changed stay `mine` and become conflicts (AC 16).
 * `conflicts: "skip"` keeps mine silently (revert of the last agent change).
 */
export function planMerge(
  base: PMNode,
  mine: PMNode,
  theirs: PMNode,
  conflicts: "review" | "skip" = "review",
): MergePlan {
  const b = blocksOf(base);
  const m = blocksOf(mine);
  const t = blocksOf(theirs);
  const hunks: MergeHunk[] = mergeBlockLists(b, m, t, sameKey);
  const replacements: MergePlan["replacements"] = [];
  const items: ReviewItem[] = [];
  let delta = 0;
  for (const h of hunks) {
    if (h.type === "mine") continue;
    if (h.type === "conflict") {
      if (conflicts === "skip") continue;
      if (h.mine.from === h.mine.to) {
        // The user deleted what the agent changed: a zero-width conflict at
        // that spot, the agent's blocks offered back (Use agent's).
        if (h.theirs.from === h.theirs.to) continue;
        const at = posAt(m, h.mine.from, mine) + delta;
        items.push(
          item(
            "conflict",
            at,
            at,
            Fragment.fromArray(
              t.slice(h.theirs.from, h.theirs.to).map((x) => x.node),
            ),
            Fragment.empty,
          ),
        );
        continue;
      }
      const from = posAt(m, h.mine.from, mine) + delta;
      const to =
        posAt(m, h.mine.to - 1, mine) + m[h.mine.to - 1].node.nodeSize + delta;
      items.push(
        item(
          "conflict",
          from,
          to,
          Fragment.fromArray(
            t.slice(h.theirs.from, h.theirs.to).map((x) => x.node),
          ),
          Fragment.fromArray(
            m.slice(h.mine.from, h.mine.to).map((x) => x.node),
          ),
        ),
      );
      continue;
    }
    const mineSlice = m.slice(h.mine.from, h.mine.to);
    const theirSlice = t.slice(h.from, h.to);
    const from = posAt(m, h.mine.from, mine);
    const to =
      mineSlice.length > 0
        ? mineSlice[mineSlice.length - 1].pos +
          mineSlice[mineSlice.length - 1].node.nodeSize
        : from;
    replacements.push({ from, to, nodes: theirSlice.map((x) => x.node) });
    // Items inside the replaced stretch, positioned in the merged document.
    const start = from + delta;
    const offsets: number[] = [];
    let cursor = start;
    for (const x of theirSlice) {
      offsets.push(cursor);
      cursor += x.node.nodeSize;
    }
    offsets.push(cursor);
    for (const c of diffBlockLists(mineSlice, theirSlice, sameKey, sameType)) {
      const at = offsets[c.afterIndex];
      if (c.kind === "removed") {
        items.push(
          item(
            "removed",
            at,
            at,
            Fragment.from(mineSlice[c.beforeIndex].node),
            Fragment.empty,
          ),
        );
        continue;
      }
      const node = theirSlice[c.afterIndex].node;
      items.push(
        item(
          c.kind,
          at,
          at + node.nodeSize,
          c.kind === "changed"
            ? Fragment.from(mineSlice[c.beforeIndex].node)
            : Fragment.empty,
          Fragment.from(node),
        ),
      );
    }
    delta += cursor - start - (to - from);
  }
  replacements.sort((x, y) => y.from - x.from);
  items.sort((x, y) => x.from - y.from);
  return { replacements, items };
}

// ── State ────────────────────────────────────────────────────────────────────

export function getReviewState(state: EditorState): AgentReviewState {
  return agentReviewKey.getState(state) ?? EMPTY_REVIEW;
}

export function pendingItems(state: EditorState): ReviewItem[] {
  return getReviewState(state).items.filter((i) => i.status === "pending");
}

/** True when the user changed the agent's block after it was applied. */
export function isEditedByUser(doc: PMNode, it: ReviewItem): boolean {
  if (it.kind === "removed") return false;
  if (it.to > doc.content.size || it.from >= it.to) return true;
  return !sameContent(doc.slice(it.from, it.to).content, it.after);
}

function mapItem(it: ReviewItem, mapping: Mapping): ReviewItem {
  if (it.from === it.to) {
    // Empty: a removed block's spot, or a reverted addition. Grows when the
    // block comes back (Revert of removed, Undo of a reverted addition).
    const from = mapping.map(it.from, -1);
    const to = mapping.map(it.to, 1);
    return { ...it, from, to };
  }
  const from = mapping.map(it.from, 1);
  const to = Math.max(from, mapping.map(it.to, -1));
  return { ...it, from, to };
}

/** Status after a document change that was not a review action. */
function reconcile(it: ReviewItem, doc: PMNode): ReviewItem | null {
  const content =
    it.from < it.to ? doc.slice(it.from, it.to).content : Fragment.empty;
  switch (it.status) {
    case "pending":
      if (
        it.kind === "removed" ||
        (it.kind === "conflict" && it.after.size === 0)
      )
        return it.from === it.to ? it : { ...it, to: it.from };
      // The block is gone: the user deleted it.
      return it.from < it.to ? it : null;
    case "reverted":
      if (it.kind === "removed") {
        return it.from === it.to ? { ...it, status: "pending" } : it;
      }
      if (it.kind === "added" && it.from === it.to) return it;
      if (sameContent(content, it.after)) return { ...it, status: "pending" };
      if (it.kind === "added") return { ...it, to: it.from };
      return it;
    default:
      return it.kind !== "removed" && it.from >= it.to ? null : it;
  }
}

export function applyReviewTransaction(
  tr: Transaction,
  value: AgentReviewState,
  newState: EditorState,
): AgentReviewState {
  const meta = tr.getMeta(agentReviewKey) as AgentReviewMeta | undefined;
  if (meta?.action === "start") {
    return { items: meta.items ?? [], focusedId: null };
  }
  if (meta?.action === "clear") return EMPTY_REVIEW;
  if (value.items.length === 0) return value;
  let items = value.items;
  if (tr.docChanged) items = items.map((it) => mapItem(it, tr.mapping));
  if (meta?.updates) {
    const byId = new Map(meta.updates.map((u) => [u.id, u]));
    items = items.map((it) => {
      const u = byId.get(it.id);
      return u ? { ...it, ...u } : it;
    });
  } else if (tr.docChanged) {
    items = items
      .map((it) => reconcile(it, newState.doc))
      .filter((it): it is ReviewItem => it !== null);
  }
  let focusedId =
    meta?.action === "focus" ? (meta.focusedId ?? null) : value.focusedId;
  const focused = items.find((i) => i.id === focusedId);
  const head = newState.selection.head;
  if (
    !focused ||
    focused.status !== "pending" ||
    // The caret left the focused change: focus ends with it.
    (meta?.action !== "focus" &&
      tr.selectionSet &&
      (head < focused.from || head > focused.to))
  ) {
    focusedId = null;
  }
  if (items.every((i) => i.status !== "pending")) {
    // Fully reviewed items are kept (an Undo can revive a revert) until the
    // next external change starts a new review.
    return { items, focusedId: null };
  }
  return { items, focusedId };
}

// ── Transactions ─────────────────────────────────────────────────────────────

function withMeta(tr: Transaction, meta: AgentReviewMeta): Transaction {
  return tr.setMeta(agentReviewKey, meta);
}

/** Start a review of the change from `snapshot` to the current document. */
export function startReviewTr(
  state: EditorState,
  snapshot: PMNode,
): Transaction {
  const items = buildReviewItems(snapshot, state.doc);
  return withMeta(state.tr, { action: "start", items }).setMeta(
    "addToHistory",
    false,
  );
}

export function clearReviewTr(state: EditorState): Transaction {
  return withMeta(state.tr, { action: "clear" }).setMeta("addToHistory", false);
}

export function acceptTr(
  state: EditorState,
  ids: number[],
): Transaction | null {
  const targets = getReviewState(state).items.filter(
    (i) => ids.includes(i.id) && i.status === "pending",
  );
  if (targets.length === 0) return null;
  return withMeta(state.tr, {
    action: "accept",
    updates: targets.map((i) => ({
      id: i.id,
      status: "accepted",
      from: i.from,
      to: i.to,
    })),
  }).setMeta("addToHistory", false);
}

/**
 * Revert pending items as one undoable transaction: a changed block gets the
 * snapshot's text back, an added block goes, a removed block returns in place
 * (AC 8, 9). Items the user edited afterwards are skipped (AC 10). A conflict
 * is resolved with the agent's version ("Use agent's").
 */
export function revertTr(
  state: EditorState,
  ids: number[],
): Transaction | null {
  const targets = getReviewState(state)
    .items.filter((i) => ids.includes(i.id) && i.status === "pending")
    .filter((i) => i.kind === "conflict" || !isEditedByUser(state.doc, i))
    .sort((a, b) => b.from - a.from);
  if (targets.length === 0) return null;
  const tr = state.tr;
  const ranges: Array<{ id: number; from: number; to: number; step: number }> =
    [];
  for (const it of targets) {
    tr.replaceWith(it.from, it.to, it.before);
    ranges.push({
      id: it.id,
      from: it.from,
      to: it.from + it.before.size,
      step: tr.steps.length,
    });
  }
  const updates = ranges.map((r) => {
    const later = tr.mapping.slice(r.step);
    const from = later.map(r.from, -1);
    return {
      id: r.id,
      status: "reverted" as const,
      from,
      to: Math.max(from, later.map(r.to, 1)),
    };
  });
  const hasConflict = targets.some((t) => t.kind === "conflict");
  return withMeta(tr, {
    action:
      hasConflict && targets.every((t) => t.kind === "conflict")
        ? "resolve"
        : "revert",
    updates: updates.map((u) => {
      const t = targets.find((x) => x.id === u.id);
      return t?.kind === "conflict" ? { ...u, status: "accepted" as const } : u;
    }),
  });
}

/** "Use mine" on a conflict: keep the user's text. */
export function useMineTr(state: EditorState, id: number): Transaction | null {
  const tr = acceptTr(state, [id]);
  if (!tr) return null;
  const meta = tr.getMeta(agentReviewKey) as AgentReviewMeta;
  return tr.setMeta(agentReviewKey, { ...meta, action: "resolve" });
}

/**
 * Merge an external change into the user's edits (conflict "Review changes")
 * as one undoable transaction; the merged blocks start a review.
 */
export function mergeReviewTr(
  state: EditorState,
  base: PMNode,
  theirs: PMNode,
): Transaction {
  const plan = planMerge(base, state.doc, theirs, "review");
  const tr = state.tr;
  for (const r of plan.replacements) tr.replaceWith(r.from, r.to, r.nodes);
  return withMeta(tr, { action: "start", items: plan.items });
}

/**
 * Revert the last external change (`agent` replaced `snapshot`) on top of
 * whatever the user did since, as one undoable transaction (AC 13). Blocks the
 * user changed after the agent keep the user's text.
 */
export function revertExternalChangeTr(
  state: EditorState,
  snapshot: PMNode,
  agent: PMNode,
): Transaction | null {
  const plan = planMerge(agent, state.doc, snapshot, "skip");
  if (plan.replacements.length === 0) return null;
  const tr = state.tr;
  for (const r of plan.replacements) tr.replaceWith(r.from, r.to, r.nodes);
  return withMeta(tr, { action: "clear" });
}

// ── Editor-level helpers ─────────────────────────────────────────────────────

function dispatch(editor: Editor, tr: Transaction | null): boolean {
  if (!tr) return false;
  editor.view.dispatch(tr);
  return true;
}

export function acceptAllChanges(editor: Editor): boolean {
  const ids = pendingItems(editor.state).map((i) => i.id);
  return dispatch(editor, acceptTr(editor.state, ids));
}

/** Revert every pending change the user did not edit since (one undo step). */
export function revertAllChanges(editor: Editor): boolean {
  const ids = pendingItems(editor.state)
    .filter((i) => i.kind !== "conflict")
    .map((i) => i.id);
  return dispatch(editor, revertTr(editor.state, ids));
}

/** Parse a Markdown body (no frontmatter) into a document of this editor's schema. */
export function parseReviewDoc(
  editor: Editor,
  markdown: string,
): PMNode | null {
  const manager = (
    editor as unknown as { markdown?: { parse(md: string): unknown } }
  ).markdown;
  if (!manager) return null;
  try {
    return editor.schema.nodeFromJSON(manager.parse(markdown));
  } catch {
    return null;
  }
}
