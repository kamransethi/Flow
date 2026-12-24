/**
 * agentReviewBar.ts — the review bar for agent/external changes:
 * "Review changes · Change X of N", previous/next, Keep, Revert, Keep all,
 * Revert all, Open diff, Done, plus a Changes card listing every changed block
 * (spec 142 AC 5; approved visual uplift).
 */

import { createButton, createIcon, createIconButton } from "./uiDomButtons";

export type AgentReviewChangeKind =
  "added" | "removed" | "changed" | "conflict";

export interface AgentReviewChange {
  id: number;
  kind: AgentReviewChangeKind;
  summary: string;
}

export interface AgentReviewBarOptions {
  /** The element the bar is inserted after (the editor root). */
  anchor: () => HTMLElement | null;
  onOpenDiff: () => void;
  onRevertAll: () => void;
  onAcceptAll: () => void;
  onFocusPrevious?: () => void;
  onFocusNext?: () => void;
  onAcceptCurrent?: () => void;
  onRevertCurrent?: () => void;
  onFocusItem?: (id: number) => void;
  onDone?: () => void;
}

export interface AgentReviewBarState {
  /** Pending changes; 0 removes the bar. */
  count: number;
  /** Agent name, or null for "An external tool". */
  source: string | null;
  /** When the external write arrived, already formatted. */
  time: string;
  /** 1-based current change; defaults to 1. */
  currentIndex?: number;
  /** Pending changes in document order, for the Changes card. */
  changes?: AgentReviewChange[];
  /** When set, Revert on the current change is disabled with this reason. */
  revertDisabledReason?: string;
}

export interface AgentReviewBar {
  update(state: AgentReviewBarState): void;
  hide(): void;
  isVisible(): boolean;
}

export const UNKNOWN_SOURCE_LABEL = "An external tool";

/** "Agent changed 1 block" / "Agent changed 3 blocks". */
export function agentReviewCountLabel(count: number): string {
  return `Agent changed ${count} ${count === 1 ? "block" : "blocks"}`;
}

const KIND_LABEL: Record<AgentReviewChangeKind, string> = {
  added: "Added",
  removed: "Removed",
  changed: "Changed",
  conflict: "Conflict",
};

export function createAgentReviewBar(
  opts: AgentReviewBarOptions,
): AgentReviewBar {
  let dock: HTMLElement | null = null;
  let bar: HTMLElement | null = null;
  let message: HTMLElement | null = null;
  let actions: HTMLElement | null = null;
  let changesEl: HTMLElement | null = null;
  let lastKey = "";

  function hide(): void {
    dock?.remove();
    dock = null;
    bar = null;
    message = null;
    actions = null;
    changesEl = null;
    lastKey = "";
  }

  function build(): void {
    dock = document.createElement("div");
    dock.className = "agent-review-dock";
    bar = document.createElement("div");
    bar.className = "ui-unsaved-bar agent-review-bar";
    bar.setAttribute("role", "status");
    bar.setAttribute("aria-label", "Review changes");
    bar.dataset.testid = "agent-review-bar";
    const badge = document.createElement("span");
    badge.className = "agent-review-badge";
    badge.setAttribute("aria-hidden", "true");
    badge.appendChild(createIcon("git-diff", 20));
    message = document.createElement("span");
    message.className = "ui-unsaved-bar-message";
    actions = document.createElement("div");
    actions.className = "ui-unsaved-bar-actions";
    bar.append(badge, message, actions);
    changesEl = document.createElement("div");
    changesEl.className = "agent-review-changes";
    changesEl.setAttribute("role", "group");
    changesEl.setAttribute("aria-label", "Changed blocks");
    dock.append(bar, changesEl);
  }

  function keepFocus(el: HTMLElement): void {
    el.addEventListener("mousedown", (e) => e.preventDefault());
  }

  function addAction(
    label: string,
    onClick: () => void,
    o: {
      testId?: string;
      variant?: "ghost" | "danger" | "primary";
      icon?: string;
      extraClass?: string;
      disabled?: boolean;
      disabledReason?: string;
    } = {},
  ): HTMLButtonElement {
    const btn = createButton({
      label,
      iconStart: o.icon,
      variant: o.variant ?? "ghost",
      size: "sm",
      disabled: o.disabled,
      disabledReason: o.disabledReason,
      title: o.disabledReason,
      extraClass: [
        o.variant === "danger" ? "ui-button-ghost" : "",
        o.extraClass ?? "",
      ]
        .filter(Boolean)
        .join(" "),
      onClick,
    });
    if (o.testId) btn.dataset.testid = o.testId;
    keepFocus(btn);
    return btn;
  }

  function addNav(
    icon: string,
    label: string,
    testId: string,
    onClick: () => void,
    disabled: boolean,
  ): HTMLButtonElement {
    const btn = createIconButton({
      icon,
      label,
      size: "sm",
      disabled,
      disabledReason: disabled ? "Only one change" : undefined,
      onClick,
    });
    btn.dataset.testid = testId;
    keepFocus(btn);
    return btn;
  }

  function separator(): HTMLElement {
    const sep = document.createElement("i");
    sep.className = "agent-review-separator";
    sep.setAttribute("aria-hidden", "true");
    return sep;
  }

  function renderActions(state: AgentReviewBarState): void {
    if (!actions) return;
    const count = state.count;
    actions.replaceChildren(
      addNav(
        "chevron-left",
        "Previous change",
        "agent-review-prev",
        () => opts.onFocusPrevious?.(),
        count <= 1,
      ),
      addNav(
        "chevron-right",
        "Next change",
        "agent-review-next",
        () => opts.onFocusNext?.(),
        count <= 1,
      ),
      separator(),
      addAction("Keep", () => opts.onAcceptCurrent?.(), {
        testId: "agent-review-keep",
        icon: "check-circle",
        extraClass: "agent-review-keep",
      }),
      addAction("Revert", () => opts.onRevertCurrent?.(), {
        testId: "agent-review-revert-current",
        variant: "danger",
        icon: "arrow-counter-clockwise",
        disabled: Boolean(state.revertDisabledReason),
        disabledReason: state.revertDisabledReason,
      }),
      addAction("Open diff", () => opts.onOpenDiff(), {
        testId: "agent-review-open-diff",
        icon: "git-compare",
      }),
      separator(),
      addAction("Keep all", () => opts.onAcceptAll(), {
        testId: "agent-review-accept-all",
      }),
      addAction("Revert all", () => opts.onRevertAll(), {
        testId: "agent-review-revert-all",
        variant: "danger",
      }),
      separator(),
      addAction("Done", () => (opts.onDone ?? opts.onAcceptAll)(), {
        testId: "agent-review-done",
        variant: "primary",
        icon: "check",
      }),
    );
  }

  function renderChanges(state: AgentReviewBarState): void {
    if (!changesEl) return;
    const changes = state.changes ?? [];
    if (changes.length === 0) {
      changesEl.hidden = true;
      changesEl.replaceChildren();
      return;
    }
    changesEl.hidden = false;
    const current = (state.currentIndex ?? 1) - 1;
    const children: HTMLElement[] = [];
    const heading = document.createElement("span");
    heading.className = "agent-review-changes-label";
    heading.textContent = `Changes · ${changes.length}`;
    children.push(heading);
    changes.forEach((change, index) => {
      const row = document.createElement("button");
      row.type = "button";
      row.className = `agent-review-change${index === current ? " is-current" : ""}`;
      row.dataset.changeId = String(change.id);
      row.dataset.kind = change.kind;
      if (index === current) row.setAttribute("aria-current", "true");
      const kindIcon = createIcon(
        change.kind === "added"
          ? "add"
          : change.kind === "removed"
            ? "trash"
            : change.kind === "conflict"
              ? "warning"
              : "edit",
        16,
      );
      kindIcon.classList.add("agent-review-change-icon");
      const kind = document.createElement("span");
      kind.className = `agent-review-change-kind is-${change.kind}`;
      kind.textContent = KIND_LABEL[change.kind] ?? change.kind;
      const text = document.createElement("span");
      text.className = "agent-review-change-text";
      text.textContent = change.summary;
      row.append(kindIcon, kind, text);
      row.addEventListener("click", () => opts.onFocusItem?.(change.id));
      keepFocus(row);
      children.push(row);
    });
    changesEl.replaceChildren(...children);
  }

  function update(state: AgentReviewBarState): void {
    if (state.count <= 0) {
      hide();
      return;
    }
    const key = JSON.stringify(state);
    if (dock?.isConnected && key === lastKey) return;
    if (!dock?.isConnected) {
      const anchor = opts.anchor();
      if (!anchor) return;
      build();
      anchor.after(dock!);
    }
    lastKey = key;
    const currentIndex = Math.max(
      1,
      Math.min(state.count, state.currentIndex ?? 1),
    );
    if (message) {
      const title = document.createElement("span");
      title.className = "agent-review-bar-title";
      const count = document.createElement("strong");
      count.className = "agent-review-bar-count";
      count.textContent = "Review changes";
      const position = document.createElement("span");
      position.className = "agent-review-bar-position";
      position.textContent = `Change ${currentIndex} of ${state.count}`;
      title.append(count, position);
      const who = document.createElement("span");
      who.className = "agent-review-bar-who";
      who.textContent = `${agentReviewCountLabel(state.count)} · ${state.source ?? UNKNOWN_SOURCE_LABEL} · ${state.time}`;
      message.replaceChildren(title, who);
    }
    renderActions({ ...state, currentIndex });
    renderChanges({ ...state, currentIndex });
  }

  return { update, hide, isVisible: () => dock?.isConnected === true };
}
