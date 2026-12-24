/**
 * DOM builders for the block menu: the searchable insert catalogue, the slash
 * menu rows and the margin handle. Classes are `ui-block-menu-*` and
 * `ui-block-handle-*`, styled by `shared/ui/block-menu.css`.
 */

import { highlightSegments } from "./blockMenuModel";
import { createIconButton, createIcon } from "./uiDomButtons";
import { createEmptyState, createInput } from "./uiDomFields";

export interface BlockMenuRowOptions {
  label: string;
  /** Codicon or gap icon name. */
  icon?: string;
  /** Muted second line. */
  description?: string;
  shortcut?: string;
  /** Small pill after the label, e.g. a heading level. */
  badge?: string;
  /** Accessible name for the badge when its visible text is terse. */
  badgeLabel?: string;
  /** Right-aligned path, clipped from the left so the file name stays visible. */
  path?: string;
  /** Query to emphasise inside the label. */
  query?: string;
  danger?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  /** Shows a trailing chevron: the row opens a submenu. */
  submenu?: boolean;
  id?: string;
  role?: "option" | "menuitem";
}

function span(className: string, text?: string): HTMLSpanElement {
  const node = document.createElement("span");
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function labelNode(label: string, query: string | undefined): HTMLSpanElement {
  const node = span("ui-block-menu-label");
  for (const segment of highlightSegments(label, query ?? "")) {
    node.append(
      segment.match
        ? span("ui-block-menu-match", segment.text)
        : document.createTextNode(segment.text),
    );
  }
  return node;
}

/** One catalogue row: icon, label, muted description and shortcut hint. */
export function createBlockMenuRow(o: BlockMenuRowOptions): HTMLButtonElement {
  const row = document.createElement("button");
  row.type = "button";
  row.className = o.danger
    ? "ui-block-menu-item ui-block-menu-item-danger"
    : "ui-block-menu-item";
  row.setAttribute("role", o.role ?? "option");
  row.tabIndex = -1;
  if (o.id) row.dataset.id = o.id;
  if (o.disabled) {
    row.setAttribute("aria-disabled", "true");
    if (o.disabledReason) row.title = o.disabledReason;
  }

  const iconSlot = span("ui-block-menu-icon");
  if (o.icon) iconSlot.append(createIcon(o.icon, 16));
  row.append(iconSlot);

  const text = span("ui-block-menu-text");
  const head = span("ui-block-menu-head");
  head.append(labelNode(o.label, o.query));
  if (o.badge) {
    const badge = span("ui-block-menu-badge", o.badge);
    if (o.badgeLabel) badge.setAttribute("aria-label", o.badgeLabel);
    head.append(badge);
  }
  text.append(head);
  if (o.description) {
    text.append(span("ui-block-menu-description", o.description));
  }
  row.append(text);

  if (o.path) {
    const path = span("ui-block-menu-path", o.path);
    path.title = o.path;
    row.append(path);
  }
  if (o.shortcut) row.append(span("ui-block-menu-shortcut", o.shortcut));
  if (o.submenu) {
    const chevron = createIcon("chevron-right", 16);
    chevron.classList.add("ui-block-menu-chevron");
    row.append(chevron);
  }
  return row;
}

export function createBlockMenuGroupLabel(text: string): HTMLElement {
  const node = document.createElement("div");
  node.className = "ui-block-menu-group";
  node.setAttribute("role", "presentation");
  node.textContent = text;
  return node;
}

export function createBlockMenuEmpty(query: string): HTMLElement {
  return createEmptyState({
    icon: "search",
    title: "No matching blocks",
    description: query.trim()
      ? `Nothing matches "${query.trim()}". Try another word.`
      : "There are no blocks to insert here.",
  });
}

export interface BlockMenuSearch {
  el: HTMLElement;
  input: HTMLInputElement;
}

export function createBlockMenuSearch(o: {
  label: string;
  placeholder: string;
}): BlockMenuSearch {
  const el = document.createElement("div");
  el.className = "ui-block-menu-search";
  const icon = createIcon("search", 16);
  icon.classList.add("ui-block-menu-search-icon");
  const input = createInput({
    type: "text",
    ariaLabel: o.label,
    placeholder: o.placeholder,
    autocomplete: "off",
    className: "ui-block-menu-input",
  });
  input.spellcheck = false;
  el.append(icon, input);
  return { el, input };
}

export interface BlockHandleElementOptions {
  addLabel: string;
  gripLabel: string;
  onAdd: (anchor: HTMLElement) => void;
  onGrip: (anchor: HTMLElement) => void;
}

/** Pointer travel, in px, above which a press on the grip is a drag. */
export const GRIP_CLICK_TOLERANCE = 4;

/**
 * The margin handle: a "+" button and the drag grip. The returned element is
 * what the drag-handle plugin makes draggable, so a press on the grip that
 * moves starts a drag and a press that does not opens the block options.
 */
export function createBlockHandleElement(
  o: BlockHandleElementOptions,
): HTMLElement {
  const root = document.createElement("div");
  root.className = "ui-block-handle";

  const add = createIconButton({
    icon: "add",
    label: o.addLabel,
    size: "sm",
    extraClass: "ui-block-handle-add",
  });
  add.addEventListener("click", () => o.onAdd(add));

  const grip = document.createElement("span");
  grip.className = "ui-block-handle-grip";
  grip.setAttribute("role", "button");
  grip.tabIndex = 0;
  grip.setAttribute("aria-label", o.gripLabel);
  grip.title = o.gripLabel;
  grip.setAttribute("aria-haspopup", "menu");
  grip.append(createIcon("gripper", 16));

  let down: { x: number; y: number } | null = null;
  grip.addEventListener("mousedown", (e) => {
    down = { x: e.clientX, y: e.clientY };
  });
  grip.addEventListener("click", (e) => {
    const moved = down ? Math.hypot(e.clientX - down.x, e.clientY - down.y) : 0;
    down = null;
    if (moved > GRIP_CLICK_TOLERANCE) return;
    o.onGrip(grip);
  });
  grip.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    o.onGrip(grip);
  });

  root.append(add, grip);
  return root;
}
