/** Git history of the open file, shown inside the Properties tab. */

import {
  createButton,
  createIcon,
  createSpinner,
} from "../../core/uiDomButtons";
import { createEmptyState } from "../../core/uiDomFields";
import { RESTORE_UNDO_COPY } from "../../../shared/restoreCopy";
import type { GitCommit, InspectorStore } from "./inspectorStore";

function relativeDate(unixSeconds: number): string {
  const diff = Math.floor(Date.now() / 1000) - unixSeconds;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 2592000) return `${Math.floor(diff / 86400)}d ago`;
  return new Date(unixSeconds * 1000).toLocaleDateString();
}

function textSpan(className: string, text: string): HTMLElement {
  const span = document.createElement("span");
  span.className = className;
  span.textContent = text;
  return span;
}

function createWorkingChangesRow(onClick: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "inspector-row inspector-commit inspector-commit-working";
  button.append(
    createIcon("git-compare", 16),
    textSpan("inspector-row-title", "Current changes"),
  );
  button.addEventListener("click", onClick);
  return button;
}

function createCommitRow(
  commit: GitCommit,
  onClick: (hash: string) => void,
  onRestore?: (hash: string) => void,
): HTMLElement {
  const item = document.createElement("div");
  item.className = "inspector-commit-item";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "inspector-row inspector-commit";

  const top = document.createElement("span");
  top.className = "inspector-commit-top";
  top.append(
    textSpan("inspector-commit-hash", commit.shortHash),
    textSpan("inspector-commit-message", commit.message),
  );
  const meta = textSpan(
    "inspector-row-meta",
    [relativeDate(commit.date), commit.author].filter(Boolean).join(" \u00b7 "),
  );
  button.append(top, meta);
  button.addEventListener("click", () => onClick(commit.hash));
  item.append(button);
  if (onRestore) {
    item.append(
      createButton({
        label: RESTORE_UNDO_COPY.restoreLabel,
        variant: "secondary",
        size: "sm",
        extraClass: "inspector-restore-button",
        onClick: () => onRestore(commit.hash),
      }),
    );
  }
  return item;
}

/** Render the history into `body` and keep it current. Returns an unsubscribe function. */
export function mountHistoryView(
  body: HTMLElement,
  store: InspectorStore,
): () => void {
  const render = (): void => {
    body.replaceChildren();
    const { history, callbacks } = store;

    if (history === null) {
      const loading = document.createElement("div");
      loading.className = "inspector-loading";
      loading.append(
        createSpinner({ size: "sm", label: "Loading history" }),
        textSpan("inspector-muted", "Loading history"),
      );
      body.append(loading);
      return;
    }

    // Always offered, so the working tree can be compared with HEAD even when
    // the file has no commits yet.
    body.append(
      createWorkingChangesRow(() => callbacks.onWorkingDiffRequest?.()),
    );

    if (history.length === 0) {
      body.append(
        createEmptyState({
          icon: "history",
          title: "No git history found",
          description: "Commits that change this file appear here.",
        }),
      );
      return;
    }
    for (const commit of history) {
      body.append(
        createCommitRow(
          commit,
          (hash) => callbacks.onGitDiffRequest?.(hash),
          callbacks.onGitRestoreRequest,
        ),
      );
    }
  };

  render();
  return store.subscribe("history", render);
}
