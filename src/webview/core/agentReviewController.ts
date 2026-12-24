/**
 * agentReviewController.ts — runs the agent edit review in the editor webview
 * (spec 142, ADR 0016). It starts a review when the external update queue
 * applies content, keeps the review bar in step with the review plugin, sends
 * the snapshot to the host (Open diff, "Revert agent change"), and saves
 * through the normal save path after every revert.
 *
 * DOM-light and injected: the editor, the bar, the save and the messages are
 * dependencies, so the whole flow runs in Jest.
 */

import type { Editor } from "@tiptap/core";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import { extractFrontmatter } from "../../shared/frontmatterUtils";
import {
  MessageType,
  postTypedMessage,
  type AgentReviewSnapshotPayload,
} from "../../shared/messageTypes";
import { createAgentReviewBar, type AgentReviewBar } from "./agentReviewBar";
import { onHostMessage } from "./hostMessageRouter";
import type { ExternalMergeVersions } from "./externalUpdateQueue";
import {
  CANT_REVERT_REASON,
  acceptAllChanges,
  acceptTr,
  agentReviewKey,
  clearReviewTr,
  getReviewState,
  isEditedByUser,
  mergeReviewTr,
  parseReviewDoc,
  pendingItems,
  revertAllChanges,
  revertExternalChangeTr,
  revertTr,
  startReviewTr,
  useMineTr,
  type AgentReviewMeta,
  type ReviewItem,
} from "./agentReviewModel";

export const ALL_REVIEWED_MESSAGE = "All agent changes reviewed";

export interface AgentReviewControllerDeps {
  getEditor: () => Editor | null;
  bar: AgentReviewBar;
  /** Normal save path (SAVE_AND_EDIT). */
  save: () => void;
  /** Status-bar message (not a toast: DESIGN § 8.1). */
  showStatus: (message: string) => void;
  postSnapshot: (payload: AgentReviewSnapshotPayload) => void;
  openDiff: () => void;
  now?: () => Date;
}

export interface AgentReviewController {
  /** The queue applied `incoming`; `baseline` is the content before it. */
  onExternalApplied(incoming: string, baseline: string | null): void;
  /** Conflict "Review changes": merge per block. */
  reviewMerge(versions: ExternalMergeVersions): void;
  /** Host "Revert agent change". */
  revertExternalChange(payload: AgentReviewSnapshotPayload): void;
  /** The host agent's name (null: "An external tool"). */
  setAgentName(name: string | null): void;
  getAgentName(): string | null;
  acceptAll(): void;
  revertAll(): void;
  openDiff(): void;
  pendingCount(): number;
  focusPrevious(): void;
  focusNext(): void;
  acceptCurrent(): void;
  revertCurrent(): void;
  focusItem(id: number): void;
}

const body = (markdown: string) =>
  extractFrontmatter(markdown)?.body ?? markdown;

function formatTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function createAgentReviewController(
  deps: AgentReviewControllerDeps,
): AgentReviewController {
  let agentName: string | null = null;
  let time = "";
  let watched: Editor | null = null;
  let tally = { accepted: 0, reverted: 0 };
  /** A conflict merge is open: it ends saved once fully resolved (AC 16). */
  let merging = false;

  const count = () => {
    const editor = deps.getEditor();
    return editor ? pendingItems(editor.state).length : 0;
  };

  const pendingInOrder = (editor: Editor): ReviewItem[] =>
    pendingItems(editor.state)
      .slice()
      .sort((a, b) => a.from - b.from);

  function currentItem(): ReviewItem | null {
    const editor = deps.getEditor();
    if (!editor) return null;
    const items = pendingInOrder(editor);
    if (items.length === 0) return null;
    const { focusedId } = getReviewState(editor.state);
    const focused = items.find((i) => i.id === focusedId);
    if (focused) return focused;
    const head = editor.state.selection.head;
    return (
      items.find((i) => head >= i.from && head <= i.to) ?? items[0] ?? null
    );
  }

  function summarize(it: ReviewItem): string {
    const fragment = it.kind === "removed" ? it.before : it.after;
    const text = fragment
      .textBetween(0, fragment.size, " ", " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!text) return it.kind === "removed" ? "Removed block" : it.kind;
    return text.length > 80 ? `${text.slice(0, 79)}…` : text;
  }

  function focusOn(it: ReviewItem): void {
    const editor = deps.getEditor();
    if (!editor) return;
    const { doc, tr } = editor.state;
    const inside = Math.min(
      it.from + (it.from < it.to ? 1 : 0),
      doc.content.size,
    );
    editor.view.dispatch(
      tr
        .setSelection(TextSelection.near(doc.resolve(inside)))
        .setMeta(agentReviewKey, { action: "focus", focusedId: it.id })
        .setMeta("addToHistory", false)
        .scrollIntoView(),
    );
  }

  function moveFocus(dir: 1 | -1): void {
    const editor = deps.getEditor();
    if (!editor) return;
    const items = pendingInOrder(editor);
    if (items.length === 0) return;
    const current = currentItem();
    const idx = current ? items.findIndex((i) => i.id === current.id) : -1;
    const next =
      idx >= 0
        ? items[(idx + dir + items.length) % items.length]
        : items[dir === 1 ? 0 : items.length - 1];
    if (next) focusOn(next);
  }

  function actOnCurrent(act: "accept" | "revert"): void {
    const editor = deps.getEditor();
    const target = currentItem();
    if (!editor || !target) return;
    const state = editor.state;
    const tr =
      act === "accept"
        ? target.kind === "conflict"
          ? useMineTr(state, target.id)
          : acceptTr(state, [target.id])
        : revertTr(state, [target.id]);
    if (!tr) return;
    editor.view.dispatch(tr);
    if (pendingItems(editor.state).length > 0) moveFocus(1);
  }

  function refreshBar(): void {
    const editor = deps.getEditor();
    const items = editor ? pendingInOrder(editor) : [];
    const current = currentItem();
    const index = current ? items.findIndex((i) => i.id === current.id) : -1;
    deps.bar.update({
      count: items.length,
      source: agentName,
      time,
      currentIndex: index >= 0 ? index + 1 : 0,
      changes: items.map((it) => ({
        id: it.id,
        kind: it.kind,
        summary: summarize(it),
      })),
      revertDisabledReason:
        editor &&
        current &&
        current.kind !== "conflict" &&
        isEditedByUser(editor.state.doc, current)
          ? CANT_REVERT_REASON
          : undefined,
    });
  }

  function onTransaction({ transaction }: { transaction: Transaction }): void {
    const meta = transaction.getMeta(agentReviewKey) as
      AgentReviewMeta | undefined;
    if (!meta && !transaction.docChanged && !transaction.selectionSet) return;
    const editor = deps.getEditor();
    if (!editor) return;
    const wasVisible = deps.bar.isVisible();
    const action = meta?.action;
    const n = meta?.updates?.length ?? 0;
    if (action === "accept") tally.accepted += n;
    if (action === "revert" || action === "resolve") tally.reverted += n;
    refreshBar();
    const reviewAction =
      action === "accept" || action === "revert" || action === "resolve";
    const resolvedMerge = merging && reviewAction && count() === 0;
    if (resolvedMerge) merging = false;
    if (
      action === "revert" ||
      (action === "resolve" && transaction.docChanged) ||
      // "Use mine" and Accept change nothing, but the merged document
      // (user edits plus the agent's blocks) still differs from disk.
      resolvedMerge
    ) {
      deps.save();
    }
    const reviewed =
      reviewAction &&
      wasVisible &&
      getReviewState(editor.state).items.length > 0 &&
      count() === 0;
    if (reviewed) {
      deps.showStatus(
        `${ALL_REVIEWED_MESSAGE} · ${tally.accepted} accepted · ${tally.reverted} reverted`,
      );
    }
  }

  function watch(editor: Editor): void {
    if (watched === editor) return;
    watched?.off("transaction", onTransaction);
    watched = editor;
    editor.on("transaction", onTransaction);
  }

  function begin(editor: Editor): void {
    watch(editor);
    tally = { accepted: 0, reverted: 0 };
    merging = false;
    time = formatTime(deps.now?.() ?? new Date());
  }

  return {
    onExternalApplied(incoming, baseline) {
      const editor = deps.getEditor();
      if (!editor) return;
      if (baseline === null) {
        // Reload / Take theirs, or a first load: no review, and an open one
        // would point into content that is gone (AC 17).
        merging = false;
        if (getReviewState(editor.state).items.length > 0) {
          editor.view.dispatch(clearReviewTr(editor.state));
        }
        return;
      }
      if (baseline === incoming) return;
      const snapshot = parseReviewDoc(editor, body(baseline));
      if (!snapshot) return;
      begin(editor);
      editor.view.dispatch(startReviewTr(editor.state, snapshot));
      // A change no block shows (whitespace, a load echo) keeps the host's
      // last real snapshot for Open diff and "Revert agent change".
      if (count() > 0) {
        deps.postSnapshot({ snapshot: baseline, agentContent: incoming });
      }
      refreshBar();
    },
    reviewMerge({ baseline, mine, incoming }) {
      const editor = deps.getEditor();
      if (!editor) return;
      const base = parseReviewDoc(editor, body(baseline ?? mine));
      const theirs = parseReviewDoc(editor, body(incoming));
      if (!base || !theirs) return;
      begin(editor);
      editor.view.dispatch(mergeReviewTr(editor.state, base, theirs));
      deps.postSnapshot({ snapshot: mine, agentContent: incoming });
      refreshBar();
      // Nothing to review: the merge is final, save it now.
      if (count() === 0) deps.save();
      else merging = true;
    },
    revertExternalChange({ snapshot, agentContent }) {
      const editor = deps.getEditor();
      if (!editor) return;
      const before = parseReviewDoc(editor, body(snapshot));
      const agent = parseReviewDoc(editor, body(agentContent));
      if (!before || !agent) return;
      watch(editor);
      const tr = revertExternalChangeTr(editor.state, before, agent);
      if (!tr) {
        deps.showStatus("No agent change left to revert");
        return;
      }
      editor.view.dispatch(tr);
      deps.save();
      deps.showStatus("Agent change reverted");
    },
    setAgentName(name) {
      agentName = name;
      if (deps.bar.isVisible()) refreshBar();
    },
    getAgentName: () => agentName,
    acceptAll() {
      const editor = deps.getEditor();
      if (editor) acceptAllChanges(editor);
    },
    revertAll() {
      const editor = deps.getEditor();
      if (editor) revertAllChanges(editor);
    },
    openDiff() {
      deps.openDiff();
    },
    pendingCount: count,
    focusPrevious: () => moveFocus(-1),
    focusNext: () => moveFocus(1),
    acceptCurrent: () => actOnCurrent("accept"),
    revertCurrent: () => actOnCurrent("revert"),
    focusItem: (id) => {
      const editor = deps.getEditor();
      if (!editor) return;
      const item = pendingInOrder(editor).find((i) => i.id === id);
      if (item) focusOn(item);
    },
  };
}

export interface InstallAgentReviewOptions {
  getEditor: () => Editor | null;
  /** The editor root; the review bar goes right after it. */
  anchor: () => HTMLElement | null;
  /** Normal save path. */
  save: () => void;
  /** Clock for the bar's time (tests). */
  now?: () => Date;
}

/**
 * The production wiring: review bar, typed messages to and from the host, and
 * the status-bar messages. Call once from editor.ts.
 */
export function installAgentReview(
  opts: InstallAgentReviewOptions,
): AgentReviewController {
  let controller: AgentReviewController | null = null;
  const bar = createAgentReviewBar({
    anchor: opts.anchor,
    onOpenDiff: () => controller?.openDiff(),
    onRevertAll: () => controller?.revertAll(),
    onAcceptAll: () => controller?.acceptAll(),
    onFocusPrevious: () => controller?.focusPrevious(),
    onFocusNext: () => controller?.focusNext(),
    onAcceptCurrent: () => controller?.acceptCurrent(),
    onRevertCurrent: () => controller?.revertCurrent(),
    onFocusItem: (id) => controller?.focusItem(id),
    onDone: () => controller?.acceptAll(),
  });
  const created = createAgentReviewController({
    getEditor: opts.getEditor,
    bar,
    save: opts.save,
    showStatus: (message) =>
      postTypedMessage(MessageType.SHOW_STATUS, { message, durationMs: 4000 }),
    postSnapshot: (payload) =>
      postTypedMessage(MessageType.EXTERNAL_CHANGE_SNAPSHOT, payload),
    openDiff: () => postTypedMessage(MessageType.OPEN_AGENT_DIFF, {}),
    now: opts.now,
  });
  controller = created;
  onHostMessage(MessageType.REVIEW_SOURCE, (message) =>
    created.setAgentName(message.agentName),
  );
  onHostMessage(MessageType.REVERT_AGENT_CHANGE, (message) =>
    created.revertExternalChange({
      snapshot: message.snapshot,
      agentContent: message.agentContent,
    }),
  );
  postTypedMessage(MessageType.GET_REVIEW_SOURCE, {});
  return created;
}
