/**
 * Link-health issues tray (spec 182 graph frame): broken links, placeholder
 * links and orphan notes collected from the graph payload. Selecting a row
 * focuses its node; actions jump to the source line or open the full list.
 */
import {
  createButton,
  createChip,
  createIconButton,
} from "../core/uiDomButtons";
import type { GraphIssue } from "./graphDetails";

export interface GraphIssuesTrayOptions {
  onFocusNode(nodeId: string): void;
  onFixLink(issue: GraphIssue): void;
  onCreateNote(issue: GraphIssue): void;
  onOpenSource(issue: GraphIssue): void;
  onOpenAllIssues(): void;
  onClose(): void;
}

interface GraphIssuesTrayHandle {
  el: HTMLElement;
  render(issues: readonly GraphIssue[]): void;
}

function issueKindLabel(kind: GraphIssue["kind"]): string {
  switch (kind) {
    case "broken":
      return "Broken link";
    case "placeholder":
      return "Placeholder";
    default:
      return "Orphan";
  }
}

export function createGraphIssuesTray(
  opts: GraphIssuesTrayOptions,
): GraphIssuesTrayHandle {
  const root = document.createElement("aside");
  root.className = "graph-issues";
  root.id = "graphIssuesTray";
  root.setAttribute("aria-label", "Link health issues");
  root.hidden = true;

  function render(issues: readonly GraphIssue[]): void {
    const header = document.createElement("header");
    header.className = "graph-issues-header";
    const title = document.createElement("h3");
    title.className = "graph-detail-title";
    title.textContent = `Link health (${issues.length})`;
    const close = createIconButton({
      icon: "close",
      label: "Close issues",
      size: "sm",
      onClick: () => opts.onClose(),
    });
    header.append(title, close);

    const top = document.createElement("div");
    top.className = "graph-issues-actions";
    top.append(
      createButton({
        label: "Open all issues",
        variant: "secondary",
        size: "sm",
        onClick: () => opts.onOpenAllIssues(),
      }),
    );

    const children: Node[] = [header, top];
    if (issues.length === 0) {
      const empty = document.createElement("p");
      empty.className = "graph-detail-empty";
      empty.textContent = "No broken links or orphan notes in this graph.";
      children.push(empty);
    } else {
      const list = document.createElement("ul");
      list.className = "graph-issues-list";
      for (const issue of issues) {
        const row = document.createElement("li");
        row.className = "graph-issue-row";
        row.dataset.issueId = issue.id;
        const head = document.createElement("div");
        head.className = "graph-issue-head";
        const focus = createButton({
          label:
            issue.kind === "orphan"
              ? `${issue.targetTitle} \u2014 ${issue.sourcePath}`
              : `${issue.sourcePath}:${issue.lineNumber} \u2192 ${issue.targetTitle}`,
          variant: "ghost",
          size: "sm",
          extraClass: "graph-issue-focus",
          onClick: () => opts.onFocusNode(issue.nodeId),
        });
        head.append(
          focus,
          createChip({
            label: issueKindLabel(issue.kind),
            variant:
              issue.kind === "broken"
                ? "danger"
                : issue.kind === "placeholder"
                  ? "neutral"
                  : "warning",
            size: "sm",
          }),
        );
        row.append(head);
        if (issue.context) {
          const context = document.createElement("p");
          context.className = "graph-detail-link-context";
          context.textContent = issue.context;
          row.append(context);
        }
        const actions = document.createElement("div");
        actions.className = "graph-issue-actions";
        if (issue.kind !== "orphan") {
          actions.append(
            createButton({
              label: "Fix link",
              variant: "secondary",
              size: "sm",
              onClick: () => opts.onFixLink(issue),
            }),
          );
          if (issue.canCreate) {
            actions.append(
              createButton({
                label: "Create note",
                variant: "ghost",
                size: "sm",
                onClick: () => opts.onCreateNote(issue),
              }),
            );
          }
        }
        actions.append(
          createButton({
            label: "Open source",
            variant: "ghost",
            size: "sm",
            onClick: () => opts.onOpenSource(issue),
          }),
        );
        row.append(actions);
        list.append(row);
      }
      children.push(list);
    }
    root.replaceChildren(...children);
  }

  return { el: root, render };
}
