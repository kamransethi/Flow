/**
 * externalUpdateQueue.ts — decides what to do with document content pushed by
 * the host (git pull, another editor, an AI agent) while the user may be
 * typing (T-10). DOM-free; timers and editor access are injected.
 *
 * - While the user typed within the idle window, the latest incoming content
 *   is kept and re-checked once they go idle.
 * - When idle, it is applied if the editor has not diverged from what was last
 *   synced with the host when the change arrived.
 * - Otherwise the user has local edits that conflict: `showConflict` lets them
 *   choose `reload()` (take the disk version), `keepMine()` (dismiss) or
 *   `reviewMerge()` (merge block by block in the agent edit review, spec 142).
 *
 * Every apply hands the review its baseline: the synced content just before
 * the apply, which is the snapshot the review compares against (ADR 0016).
 *
 * "Synced" content is the editor's serialization (with frontmatter) at the
 * moment it was sent to, or applied from, the host.
 */

export const EXTERNAL_UPDATE_IDLE_MS = 2000;

export type ExternalUpdateDecision = "noop" | "defer" | "apply" | "conflict";

export interface ExternalUpdateInput {
  incoming: string;
  /** The editor's current serialized content. */
  current: string;
  /** Last synced content when the update arrived; null if never synced. */
  baseline: string | null;
  msSinceLastEdit: number;
  idleMs?: number;
}

export function decideExternalUpdate(
  input: ExternalUpdateInput,
): ExternalUpdateDecision {
  const idleMs = input.idleMs ?? EXTERNAL_UPDATE_IDLE_MS;
  if (input.incoming === input.current) return "noop";
  if (input.msSinceLastEdit < idleMs) return "defer";
  if (input.baseline === null || input.current === input.baseline) {
    return "apply";
  }
  return "conflict";
}

export interface ExternalUpdateQueueDeps<TTimer> {
  idleMs?: number;
  now: () => number;
  setTimer: (fn: () => void, ms: number) => TTimer;
  clearTimer: (handle: TTimer) => void;
  getCurrent: () => string;
  getLastEditTime: () => number;
  /**
   * Apply incoming content to the editor (not undoable). `ctx.baseline` is
   * the synced content just before the apply (null if never synced).
   */
  apply: (markdown: string, ctx: ExternalApplyContext) => void;
  showConflict: () => void;
  hideConflict: () => void;
  /** Conflict action "Review changes": merge the three versions per block. */
  reviewMerge?: (versions: ExternalMergeVersions) => void;
}

export interface ExternalApplyContext {
  baseline: string | null;
}

export interface ExternalMergeVersions {
  /** Synced content when the external change arrived. */
  baseline: string | null;
  /** The editor's content now (the user's edits). */
  mine: string;
  /** The external content. */
  incoming: string;
}

export interface ExternalUpdateQueue {
  /** Content pushed by the host. */
  receive(incoming: string): void;
  /** Record content just sent to, or applied from (hostContent = raw), the host. */
  noteSynced(content: string, hostContent?: string): void;
  /** Conflict action: apply the pending disk content. */
  reload(): void;
  /** Conflict action: drop the pending disk content. */
  keepMine(): void;
  /** Conflict action: hand baseline, mine and incoming to the review. */
  reviewMerge(): void;
  hasPending(): boolean;
  dispose(): void;
}

interface Pending {
  incoming: string;
  baseline: string | null;
}

export function createExternalUpdateQueue<TTimer>(
  deps: ExternalUpdateQueueDeps<TTimer>,
): ExternalUpdateQueue {
  const idleMs = deps.idleMs ?? EXTERNAL_UPDATE_IDLE_MS;
  let lastSynced: string | null = null;
  // Raw host text the baseline came from; may differ from its serialization.
  let lastHostContent: string | null = null;
  let pending: Pending | null = null;
  let timer: TTimer | null = null;

  function cancelTimer(): void {
    if (timer !== null) deps.clearTimer(timer);
    timer = null;
  }

  function clearPending(): void {
    cancelTimer();
    pending = null;
    deps.hideConflict();
  }

  function applyPending(): void {
    if (!pending) return;
    const { incoming } = pending;
    // The editor's content right before the apply is the review snapshot.
    // Never synced (null) means first load: nothing to review.
    const baseline = pending.baseline === null ? null : deps.getCurrent();
    clearPending();
    deps.apply(incoming, { baseline });
  }

  function evaluate(): void {
    if (!pending) return;
    // Disk content equals what was last synced: nothing external to apply and
    // any local edits stay. Skips a full-document serialization (large docs).
    if (pending.baseline !== null && pending.incoming === pending.baseline) {
      clearPending();
      return;
    }
    const msSinceLastEdit = deps.now() - deps.getLastEditTime();
    const decision = decideExternalUpdate({
      incoming: pending.incoming,
      current: deps.getCurrent(),
      baseline: pending.baseline,
      msSinceLastEdit,
      idleMs,
    });
    switch (decision) {
      case "noop":
        clearPending();
        return;
      case "defer":
        cancelTimer();
        timer = deps.setTimer(
          () => {
            timer = null;
            evaluate();
          },
          Math.max(0, idleMs - msSinceLastEdit),
        );
        return;
      case "apply":
        applyPending();
        return;
      case "conflict":
        cancelTimer();
        deps.showConflict();
        return;
    }
  }

  return {
    receive(incoming) {
      // A re-send of the host content the editor already reflects (e.g. the
      // READY reply after the initial UPDATE): skip before any serialization.
      if (lastHostContent !== null && incoming === lastHostContent) {
        clearPending();
        return;
      }
      pending = { incoming, baseline: lastSynced };
      evaluate();
    },
    noteSynced(content, hostContent) {
      lastSynced = content;
      lastHostContent = hostContent ?? content;
    },
    reload() {
      // "Reload" / "Take theirs" is the user's choice: apply without review.
      if (!pending) return;
      const { incoming } = pending;
      clearPending();
      deps.apply(incoming, { baseline: null });
    },
    keepMine() {
      clearPending();
    },
    reviewMerge() {
      if (!pending) return;
      const versions: ExternalMergeVersions = {
        baseline: pending.baseline,
        mine: deps.getCurrent(),
        incoming: pending.incoming,
      };
      clearPending();
      deps.reviewMerge?.(versions);
    },
    hasPending: () => pending !== null,
    dispose() {
      cancelTimer();
      pending = null;
    },
  };
}
