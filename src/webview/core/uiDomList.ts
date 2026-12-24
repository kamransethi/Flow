/**
 * DOM builders for the shared list and list row, used by the find bar results
 * and the Issues tab. Styles live in `shared/ui/list.css` (flat `ui-list-*`
 * classes). A row with `onSelect` is a button; without it, a plain block.
 */
import { createIcon, createIconButton } from "./uiDomButtons";

export type ListRowTone = "warning" | "danger";

export interface ListRowOptions {
  /** Main text. Pass a Node to highlight part of it. */
  primary: string | Node;
  /** Muted second line. */
  secondary?: string;
  /** Right-aligned detail, such as a line number. */
  meta?: string;
  /** Codicon name shown before the text. */
  icon?: string;
  tone?: ListRowTone;
  selected?: boolean;
  title?: string;
  /** Makes the row a button. */
  onSelect?: () => void;
  /**
   * A second action beside the row (an icon button, so it is never nested in
   * the row's own button). `label` is its tooltip and accessible name.
   */
  action?: { icon: string; label: string; onClick: () => void };
}

function textEl(className: string, content: string | Node): HTMLElement {
  const node = document.createElement("span");
  node.className = className;
  node.append(content);
  return node;
}

export function createList(label: string): HTMLUListElement {
  const list = document.createElement("ul");
  list.className = "ui-list";
  list.setAttribute("aria-label", label);
  return list;
}

export function createListRow(o: ListRowOptions): HTMLLIElement {
  const item = document.createElement("li");
  item.className = "ui-list-item";

  const row = document.createElement(o.onSelect ? "button" : "div");
  row.className = `ui-list-row${o.tone ? ` ui-list-row-${o.tone}` : ""}${o.selected ? " ui-list-row-selected" : ""}`;
  if (row instanceof HTMLButtonElement) row.type = "button";
  if (o.title) row.title = o.title;
  if (o.selected !== undefined && o.onSelect) {
    row.setAttribute("aria-current", String(o.selected));
  }

  if (o.icon) {
    const icon = createIcon(o.icon, 16);
    icon.classList.add("ui-list-row-icon");
    row.appendChild(icon);
  }

  const body = document.createElement("span");
  body.className = "ui-list-row-body";
  body.appendChild(textEl("ui-list-row-primary", o.primary));
  if (o.secondary) {
    body.appendChild(textEl("ui-list-row-secondary", o.secondary));
  }
  row.appendChild(body);

  if (o.meta) row.appendChild(textEl("ui-list-row-meta", o.meta));
  if (o.onSelect) row.addEventListener("click", o.onSelect);

  item.appendChild(row);
  if (o.action) {
    const { icon, label, onClick } = o.action;
    item.classList.add("ui-list-item-has-action");
    item.appendChild(
      createIconButton({
        icon,
        label,
        size: "sm",
        onClick,
      }),
    );
  }
  return item;
}
