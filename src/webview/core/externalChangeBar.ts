/**
 * externalChangeBar.ts — the non-modal bar shown when an external change to
 * the open file conflicts with unsynced local edits (T-10, spec 142).
 * Uses the shared unsaved bar (`ui-unsaved-bar`, sticky at the bottom of the
 * page), placed right after the editor element.
 *
 * Two variants (spec 142 AC 15):
 * - known agent: "The agent changed this file while you were editing" with
 *   Keep mine, Take theirs and Review changes;
 * - unknown source: "File changed on disk" with Keep mine, Reload and, when
 *   the review is wired, Review changes.
 */

import { createUnsavedBar, type UnsavedBarAction } from "./uiDomPanels";

export interface ExternalChangeBarOptions {
  /** The element the bar is inserted after (the editor root). */
  anchor: () => HTMLElement | null;
  /** Apply the disk version, discarding local edits. */
  onReload: () => void;
  /** Dismiss; the next save writes the local version. */
  onKeepMine: () => void;
  /** Merge block by block in the agent edit review. */
  onReviewMerge?: () => void;
}

export interface ExternalChangeBarShowOptions {
  /** "agent" when the host has a known agent, else "unknown". */
  source?: "agent" | "unknown";
  agentName?: string;
}

export interface ExternalChangeBar {
  show(opts?: ExternalChangeBarShowOptions): void;
  hide(): void;
  isVisible(): boolean;
}

const AGENT_MESSAGE = "The agent changed this file while you were editing";
const UNKNOWN_MESSAGE = "File changed on disk";

export function createExternalChangeBar(
  opts: ExternalChangeBarOptions,
): ExternalChangeBar {
  let el: HTMLElement | null = null;

  function hide(): void {
    el?.remove();
    el = null;
  }

  function build(source: "agent" | "unknown"): HTMLElement {
    const { onReviewMerge } = opts;
    const reloadLabel = source === "agent" ? "Take theirs" : "Reload";
    const message = source === "agent" ? AGENT_MESSAGE : UNKNOWN_MESSAGE;
    if (!onReviewMerge) {
      return createUnsavedBar({
        message,
        primaryLabel: reloadLabel,
        discardLabel: "Keep mine",
        discardDanger: false,
        onPrimary: () => opts.onReload(),
        onDiscard: () => opts.onKeepMine(),
        testId: "external-change-bar",
        primaryTestId: "external-change-reload",
      });
    }
    const reload: UnsavedBarAction = {
      label: reloadLabel,
      onClick: () => opts.onReload(),
      testId: "external-change-reload",
    };
    return createUnsavedBar({
      message,
      primaryLabel: "Review changes",
      discardLabel: "Keep mine",
      discardDanger: false,
      actions: [reload],
      onPrimary: () => onReviewMerge(),
      onDiscard: () => opts.onKeepMine(),
      testId: "external-change-bar",
      primaryTestId: "external-change-review",
    });
  }

  function show(showOpts: ExternalChangeBarShowOptions = {}): void {
    const source = showOpts.source ?? "unknown";
    if (el?.isConnected && el.dataset.source === source) return;
    hide();
    const anchor = opts.anchor();
    if (!anchor) return;
    el = build(source);
    el.dataset.source = source;
    anchor.after(el);
  }

  return { show, hide, isVisible: () => el?.isConnected === true };
}
