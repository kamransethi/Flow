/** Links tab: notes that link to this file, and the links it makes. */

import type { InspectorTabInstance } from "../../core/inspectorTabs";
import {
  createBadge,
  createIcon,
  createIconButton,
  createSpinner,
} from "../../core/uiDomButtons";
import { createEmptyState, createInlineError } from "../../core/uiDomFields";
import { createInspectorGroup } from "./inspectorGroup";
import {
  currentInspectorStore,
  type NavigationReferenceItem,
} from "./inspectorStore";

function referenceName(reference: NavigationReferenceItem): string {
  if (reference.title) return reference.title;
  const filename = reference.notePath.split("/").pop() || reference.notePath;
  return filename.replace(/\.md$/i, "");
}

function textDiv(className: string, text: string): HTMLElement {
  const div = document.createElement("div");
  div.className = className;
  div.textContent = text;
  return div;
}

function createReferenceRow(
  reference: NavigationReferenceItem,
  onOpen: (reference: NavigationReferenceItem) => void,
): HTMLButtonElement {
  const row = document.createElement("button");
  row.type = "button";
  row.className = "inspector-row inspector-link";
  row.classList.toggle("is-broken", reference.broken);
  row.dataset.path = reference.notePath;

  const top = document.createElement("div");
  top.className = "inspector-link-top";
  const title = document.createElement("span");
  title.className = "inspector-row-title";
  title.textContent = referenceName(reference);
  top.append(title);
  if (reference.broken) {
    top.append(createBadge("Broken", { variant: "danger", size: "sm" }));
  }
  if (reference.occurrenceCount > 1) {
    top.append(
      createBadge(`x${reference.occurrenceCount}`, {
        variant: "neutral",
        size: "sm",
      }),
    );
  }
  row.append(top, textDiv("inspector-row-meta", reference.notePath));
  if (reference.fragment) {
    row.append(textDiv("inspector-link-context", `#${reference.fragment}`));
  }
  if (reference.context) {
    row.append(textDiv("inspector-link-context", reference.context));
  }
  row.addEventListener("click", () => onOpen(reference));
  return row;
}

function createLoading(label: string): HTMLElement {
  const loading = document.createElement("div");
  loading.className = "inspector-loading";
  const message = document.createElement("span");
  message.className = "inspector-muted";
  message.textContent = label;
  loading.append(createSpinner({ size: "sm", label }), message);
  return loading;
}

function renderGroup(
  parent: HTMLElement,
  id: string,
  title: string,
  emptyTitle: string,
  items: NavigationReferenceItem[],
  onOpen: (reference: NavigationReferenceItem) => void,
): void {
  const group = createInspectorGroup({ id, title, count: items.length });
  if (items.length === 0) {
    group.body.append(createEmptyState({ title: emptyTitle }));
  } else {
    for (const item of items) {
      group.body.append(createReferenceRow(item, onOpen));
    }
  }
  parent.append(group.el);
}

export function mountLinksTab(container: HTMLElement): InspectorTabInstance {
  const store = currentInspectorStore();

  const root = document.createElement("div");
  root.className = "inspector-links";

  const toolbar = document.createElement("div");
  toolbar.className = "inspector-toolbar";
  const toolbarLabel = document.createElement("span");
  toolbarLabel.className = "inspector-toolbar-label";
  toolbarLabel.textContent = "Links in this note";
  const refresh = createIconButton({
    label: "Refresh links",
    icon: "refresh",
    size: "sm",
    onClick: () => store.requestLinksRefresh(),
  });
  refresh.classList.add("inspector-refresh");
  toolbar.append(toolbarLabel, refresh);

  const content = document.createElement("div");
  content.className = "inspector-links-content";
  root.append(toolbar, content);
  container.append(root);

  const render = (): void => {
    const { references, linksStatus, linksRefreshing } = store;

    refresh.disabled = linksRefreshing;
    refresh.classList.toggle("is-refreshing", linksRefreshing);
    refresh.setAttribute("aria-busy", String(linksRefreshing));
    refresh.replaceChildren(
      linksRefreshing
        ? createSpinner({ size: "sm", label: "Refreshing links" })
        : createIcon("refresh", 14),
    );

    content.replaceChildren();

    if (linksStatus === "error") {
      content.append(
        createInlineError({
          message: "Could not load links",
          reason: "The editor did not answer in time.",
          hint: "Check that the workspace is open, then try again.",
          onRetry: () => store.requestLinksRefresh(),
        }),
      );
    }
    if (references === null) {
      if (linksStatus !== "error") {
        content.append(createLoading("Loading links"));
      }
      return;
    }
    const unlinked = references.unlinkedMentions ?? [];
    if (
      references.backlinks.length === 0 &&
      references.outgoing.length === 0 &&
      unlinked.length === 0
    ) {
      content.append(
        createEmptyState({
          icon: "link",
          title: "No links yet",
          description:
            "Notes that link here and links in this note appear here.",
        }),
      );
      return;
    }
    renderGroup(
      content,
      "backlinks",
      "Backlinks",
      "No backlinks yet",
      references.backlinks,
      (reference) => store.openNote(reference.notePath),
    );
    renderGroup(
      content,
      "outgoing-links",
      "Outgoing links",
      "No outgoing links yet",
      references.outgoing,
      // A broken link has no note to open: show the writer which link to fix.
      (reference) =>
        reference.broken
          ? store.selectLink(reference)
          : store.openNote(reference.notePath),
    );
    if (unlinked.length > 0) {
      renderGroup(
        content,
        "unlinked-mentions",
        "Unlinked mentions",
        "No unlinked mentions",
        unlinked,
        (reference) => store.openNote(reference.notePath),
      );
    }
  };

  render();
  const unsubscribe = store.subscribe("references", render);
  return {
    refresh: render,
    dispose: () => {
      unsubscribe();
      root.remove();
    },
  };
}
