/**
 * Selected-node detail card (spec 182 graph frame): title, folder, tags,
 * properties, link/backlink counts, exact links and the node's actions.
 */
import type { GraphNodeDetails, GraphLinkDetail } from "./graphDetails";
import { createButton, createChip } from "../core/uiDomButtons";

export interface GraphDetailCardOptions {
  onOpenNote(details: GraphNodeDetails): void;
  onLocalGraph(details: GraphNodeDetails): void;
  onShowIssues(): void;
  onFixLink(details: GraphNodeDetails): void;
  onCreateNote(details: GraphNodeDetails): void;
  onRefocusNode?(nodeId: string): void;
}

export interface GraphDetailCardHandle {
  el: HTMLElement;
  render(details: GraphNodeDetails | null): void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function linkRows(
  title: string,
  links: readonly GraphLinkDetail[],
  refocus?: (nodeId: string) => void,
): HTMLElement {
  const section = el("section", "graph-detail-section");
  section.append(
    el("h4", "graph-detail-heading", `${title} (${links.length})`),
  );
  if (links.length === 0) {
    section.append(el("p", "graph-detail-empty", `No ${title.toLowerCase()}.`));
    return section;
  }
  const list = document.createElement("ul");
  list.className = "graph-detail-links";
  for (const link of links) {
    const item = document.createElement("li");
    item.className = "graph-detail-link";
    const meta: Node[] = [];
    if (link.lineNumber !== undefined) {
      meta.push(
        el("span", "graph-detail-link-line", `line ${link.lineNumber}`),
      );
    }
    if (link.context) {
      meta.push(el("span", "graph-detail-link-context", link.context));
    }
    if (refocus && link.otherNodeExists) {
      const row = createButton({
        label: link.otherTitle,
        variant: "ghost",
        size: "sm",
        extraClass: "graph-detail-link-button",
        title: `Focus ${link.otherTitle}`,
        onClick: () => refocus(link.otherNodeId),
      });
      row.append(...meta);
      item.append(row);
    } else {
      item.append(
        el("span", "graph-detail-link-label", link.otherTitle),
        ...meta,
      );
    }
    list.append(item);
  }
  section.append(list);
  return section;
}

export function createGraphDetailCard(
  opts: GraphDetailCardOptions,
): GraphDetailCardHandle {
  const root = el("aside", "graph-detail");
  root.id = "graphDetailCard";
  root.setAttribute("aria-label", "Selected note");
  root.hidden = true;

  function action(
    label: string,
    onClick: () => void,
    variant: "primary" | "secondary" | "ghost" = "secondary",
  ): HTMLButtonElement {
    return createButton({
      label,
      variant,
      size: "sm",
      onClick,
    });
  }

  function render(details: GraphNodeDetails | null): void {
    root.hidden = !details;
    if (!details) {
      root.replaceChildren();
      return;
    }
    const header = el("header", "graph-detail-header");
    const titles = el("div", "graph-detail-titles");
    titles.append(
      el("h3", "graph-detail-title", details.label),
      el(
        "p",
        "graph-detail-folder",
        details.folder ||
          (details.isMissing ? "Missing target" : "Workspace root"),
      ),
    );
    header.append(titles);

    const meta = el("p", "graph-detail-meta");
    meta.textContent = `${details.outbound.length} outgoing \u00b7 ${details.inbound.length} backlinks`;

    const actions = el("div", "graph-detail-actions");
    if (details.isMissing) {
      actions.append(
        action("Fix link", () => opts.onFixLink(details), "primary"),
      );
      if (details.creatableTarget) {
        actions.append(action("Create note", () => opts.onCreateNote(details)));
      }
    } else {
      actions.append(
        action("Open note", () => opts.onOpenNote(details), "primary"),
      );
    }
    actions.append(
      action("Local graph", () => opts.onLocalGraph(details)),
      action("Show issues", () => opts.onShowIssues(), "ghost"),
    );

    const tagsSection = el("section", "graph-detail-section");
    tagsSection.append(el("h4", "graph-detail-heading", "Tags"));
    if (details.tags.length === 0) {
      tagsSection.append(el("p", "graph-detail-empty", "No tags."));
    } else {
      const chips = el("div", "graph-detail-chips");
      for (const tag of details.tags) {
        chips.append(createChip({ label: `#${tag}`, size: "sm" }));
      }
      tagsSection.append(chips);
    }

    const children: Node[] = [header, meta, actions, tagsSection];
    if (details.properties.length > 0) {
      const props = el("section", "graph-detail-section");
      props.append(el("h4", "graph-detail-heading", "Properties"));
      const list = document.createElement("ul");
      list.className = "graph-detail-properties";
      for (const prop of details.properties) {
        list.append(
          el("li", "graph-detail-property", `${prop.key}: ${prop.value}`),
        );
      }
      props.append(list);
      children.push(props);
    }
    if (details.isMissing && details.occurrences.length > 0) {
      const occurrences = el("section", "graph-detail-section");
      occurrences.append(
        el(
          "h4",
          "graph-detail-heading",
          `Linked from (${details.occurrences.length})`,
        ),
      );
      const list = document.createElement("ul");
      list.className = "graph-detail-links";
      for (const o of details.occurrences) {
        list.append(
          el(
            "li",
            "graph-detail-link",
            `${o.sourcePath}:${Math.max(1, o.lineNumber)} (${o.rawTarget})`,
          ),
        );
      }
      occurrences.append(list);
      children.push(occurrences);
    } else {
      children.push(
        linkRows("Outbound links", details.outbound, opts.onRefocusNode),
        linkRows("Backlinks", details.inbound, opts.onRefocusNode),
      );
    }
    root.replaceChildren(...children);
  }

  return { el: root, render };
}
