/**
 * Context menu in the shared Flow menu look (`ui-menu`, styled by
 * shared/ui/menu.css). Right-click menus for text, tables and images build
 * their entries and open them here: sections, separators, icons, shortcut
 * hints, disabled items with a reason, danger items last, and one level of
 * submenus.
 *
 * The menu opens at a viewport point, takes focus for arrow-key navigation and
 * hands focus back through `restoreFocus` before running an action, so the
 * editor selection is live when the action starts.
 */

import { createIcon, createSwatch } from "./uiDomButtons";
import {
  COMMAND_GROUP_LABELS,
  EDITOR_COMMAND_IDS,
  commandIcon,
  commandLabel,
  commandShortcutLabel,
  getCommandMeta,
  getEditorCommand,
  isCommandAvailable,
  listEditorCommands,
  runEditorCommand,
  type EditorCommandArgs,
  type EditorCommandId,
} from "./editorCommands";
import {
  handleMenuKeydown,
  menuItemClass,
  menuItemRole,
  MENU_ITEM_SELECTOR,
  orderMenuEntries,
  showFloating,
  type MenuEntry,
  type MenuItemEntry,
} from "./uiDomOverlays";
import type { Editor } from "@tiptap/core";
import { activateExclusive } from "./exclusiveOverlay";

/** A named action with an icon; `run` returns false when it did not apply. */
export interface MenuAction {
  id: string;
  label: string;
  /** Codicon name or gap icon name (see icons/gapIcons.ts). */
  icon: string;
  run: () => boolean;
  danger?: boolean;
  /**
   * Re-evaluated each time the entry is built. False renders the item
   * disabled (still visible and focusable) with `disabledReason` beside it.
   */
  isEnabled?: () => boolean;
  /** Why the action is unavailable; shown as secondary text while disabled. */
  disabledReason?: string;
}

export interface SubmenuEntry {
  type: "submenu";
  id?: string;
  label: string;
  icon?: string;
  disabled?: boolean;
  disabledReason?: string;
  items: readonly ContextMenuEntry[];
}

/** One icon button of a strip; `tooltip` replaces the label as its title. */
export interface StripButtonEntry extends MenuItemEntry {
  tooltip?: string;
}

/**
 * A row of icon buttons (`role="group"`), one or more groups divided by a
 * separator. Arrow keys move inside it; the buttons behave as menu items.
 */
export interface StripEntry {
  type: "strip";
  id?: string;
  /** Accessible name of the group. */
  label: string;
  groups: readonly (readonly StripButtonEntry[])[];
}

export type ContextMenuEntry = MenuEntry | SubmenuEntry | StripEntry;

export interface OpenContextMenuOptions {
  /** Accessible name of the menu. */
  label: string;
  /**
   * Puts the editor selection and focus back. Runs before an item's action
   * and on Escape or Tab, while the menu is still open, so `onClose` may
   * discard the state it reads.
   */
  restoreFocus?: () => void;
  onClose?: () => void;
  /** Invoking element; the menu copies its theme scope (light paper vs dark chrome). */
  origin?: Element | null;
}

export interface ContextMenuHandle {
  el: HTMLElement;
  close: () => void;
  isOpen: () => boolean;
}

const SUBMENU_GAP = 2;

/** Hover opens a submenu only after the pointer rests this long (150-300 ms). */
export const SUBMENU_OPEN_DELAY_MS = 200;
/** Longer re-check delay while the pointer travels inside the aim cone. */
export const SUBMENU_AIM_DELAY_MS = 500;

const STRIP_ITEM_SELECTOR = ".ui-menu-strip-item";

/**
 * Same ordering rules as `orderMenuEntries` (danger items last behind one
 * separator; separators never lead, trail or repeat), with submenu triggers
 * treated as ordinary items.
 */
export function orderContextMenuEntries(
  entries: readonly ContextMenuEntry[],
): ContextMenuEntry[] {
  const submenus = new Map<MenuItemEntry, SubmenuEntry | StripEntry>();
  const proxied = entries.map((entry): MenuEntry => {
    if (entry.type !== "submenu" && entry.type !== "strip") return entry;
    const proxy: MenuItemEntry = { type: "item", label: entry.label };
    submenus.set(proxy, entry);
    return proxy;
  });
  return orderMenuEntries(proxied).map((entry) =>
    entry.type === "item" ? (submenus.get(entry) ?? entry) : entry,
  );
}

/** An item whose label, icon, shortcut and danger style come from the registry. */
export function commandMenuEntry(
  editor: Editor,
  id: EditorCommandId,
  opts: { disabledReason?: string; args?: EditorCommandArgs } = {},
): MenuItemEntry {
  const enabled = getEditorCommand(id)?.isEnabled?.(editor) ?? true;
  return {
    type: "item",
    id,
    label: commandLabel(id),
    icon: commandIcon(id),
    shortcut: commandShortcutLabel(id),
    danger: getCommandMeta(id)?.danger,
    disabled: !enabled,
    disabledReason: enabled
      ? undefined
      : (opts.disabledReason ?? getCommandMeta(id)?.disabledReason),
    onSelect: () => runEditorCommand(id, editor, opts.args),
  };
}

/**
 * "Turn into" submenu built from the registry's block-handle commands in the
 * text, turn-into and list groups, with the active block type checked.
 * Returns null when the registry lists none.
 */
export function turnIntoSubmenu(editor: Editor): SubmenuEntry | null {
  const turnIntoGroups = new Set(["text", "turnInto", "lists"]);
  const ids = listEditorCommands({ surface: "blockHandle", context: "text" })
    .filter((meta) => turnIntoGroups.has(meta.group))
    .map((meta) => meta.id)
    .filter((id): id is EditorCommandId =>
      (EDITOR_COMMAND_IDS as readonly string[]).includes(id),
    );
  const items = ids.map((id): MenuItemEntry => ({
    ...commandMenuEntry(editor, id),
    type: "radio",
    checked: getEditorCommand(id)?.isActive?.(editor) ?? false,
  }));
  if (items.length === 0) return null;
  return {
    type: "submenu",
    id: "turnInto",
    label: COMMAND_GROUP_LABELS.turnInto,
    icon: "arrow-swap",
    items,
  };
}

/** Inline formatting in the order the Format submenu lists it; Clear formatting last. */
const FORMAT_SUBMENU_IDS: readonly EditorCommandId[] = [
  "format.bold",
  "format.italic",
  "format.underline",
  "format.strike",
  "format.code",
  "format.highlight",
];

/**
 * "Format" submenu built from the registry: Bold, Italic, Underline,
 * Strikethrough, Inline code and Highlight, then Clear formatting.
 */
export function formatSubmenu(editor: Editor): SubmenuEntry {
  return {
    type: "submenu",
    id: "format",
    label: COMMAND_GROUP_LABELS.format,
    icon: "text-size",
    items: [
      ...FORMAT_SUBMENU_IDS.filter(isCommandAvailable).map((id) =>
        commandMenuEntry(editor, id),
      ),
      { type: "separator" },
      ...(isCommandAvailable("format.clear")
        ? [commandMenuEntry(editor, "format.clear")]
        : []),
    ],
  };
}

/** An item for a plain action; `onFailed` receives the label when `run` returns false. */
export function actionMenuEntry(
  action: MenuAction,
  onFailed?: (label: string) => void,
): MenuItemEntry {
  const enabled = action.isEnabled?.() ?? true;
  return {
    type: "item",
    id: action.id,
    label: action.label,
    icon: action.icon,
    danger: action.danger,
    disabled: !enabled,
    disabledReason: enabled ? undefined : action.disabledReason,
    onSelect: () => {
      if (!action.run()) onFailed?.(action.label);
    },
  };
}

type RenderedEntry = MenuItemEntry | SubmenuEntry;

function iconNode(name: string): HTMLElement | SVGElement {
  const icon = createIcon(name, 16);
  icon.classList.add("ui-menu-icon");
  return icon;
}

function renderStrip(
  entry: StripEntry,
  nodes: Map<HTMLElement, RenderedEntry>,
): HTMLElement {
  const group = document.createElement("div");
  group.className = "ui-menu-strip";
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", entry.label);
  entry.groups.forEach((buttons, index) => {
    if (index > 0) {
      const divider = document.createElement("div");
      divider.className = "ui-menu-strip-divider";
      divider.setAttribute("role", "separator");
      divider.setAttribute("aria-orientation", "vertical");
      group.append(divider);
    }
    for (const button of buttons) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = button.danger
        ? "ui-menu-strip-item ui-menu-strip-item-danger"
        : "ui-menu-strip-item";
      btn.setAttribute("role", "menuitem");
      btn.setAttribute("aria-label", button.label);
      btn.title = button.tooltip ?? button.label;
      btn.tabIndex = -1;
      if (button.id) btn.dataset.id = button.id;
      if (button.icon) btn.append(iconNode(button.icon));
      if (button.disabled) {
        btn.setAttribute("aria-disabled", "true");
        if (button.disabledReason) {
          btn.title = `${button.label}: ${button.disabledReason}`;
        }
      }
      nodes.set(btn, button);
      group.append(btn);
    }
  });
  return group;
}

function renderEntry(
  entry: ContextMenuEntry,
  nodes: Map<HTMLElement, RenderedEntry>,
): HTMLElement {
  if (entry.type === "strip") return renderStrip(entry, nodes);
  if (entry.type === "separator") {
    const sep = document.createElement("div");
    sep.className = "ui-menu-separator";
    sep.setAttribute("role", "separator");
    return sep;
  }
  if (entry.type === "label") {
    const label = document.createElement("div");
    label.className = "ui-menu-label";
    label.setAttribute("role", "presentation");
    label.textContent = entry.label;
    return label;
  }

  const submenu = entry.type === "submenu";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className =
    entry.type === "submenu" ? "ui-menu-item" : menuItemClass(entry);
  btn.setAttribute(
    "role",
    entry.type === "submenu" ? "menuitem" : menuItemRole(entry.type),
  );
  btn.tabIndex = -1;
  if (entry.id) btn.dataset.id = entry.id;

  if (submenu) {
    btn.setAttribute("aria-haspopup", "menu");
    btn.setAttribute("aria-expanded", "false");
  }
  if (entry.type === "checkbox" || entry.type === "radio") {
    btn.setAttribute("aria-checked", entry.checked ? "true" : "false");
    btn.append(iconNode("check"));
  } else if (entry.icon) {
    btn.append(iconNode(entry.icon));
  }
  if (entry.type !== "submenu" && entry.swatch) {
    btn.append(createSwatch(entry.swatch));
  }

  const text = document.createElement("span");
  text.className = "ui-menu-text";
  text.textContent = entry.label;
  btn.append(text);

  if (entry.type !== "submenu" && entry.shortcut) {
    const kbd = document.createElement("span");
    kbd.className = "ui-menu-shortcut";
    kbd.textContent = entry.shortcut;
    btn.append(kbd);
  }
  if (submenu) {
    const chevron = createIcon("chevron-right", 14);
    chevron.classList.add("ui-menu-chevron");
    btn.append(chevron);
  }

  if (entry.disabled) {
    btn.setAttribute("aria-disabled", "true");
    if (entry.disabledReason) {
      btn.title = entry.disabledReason;
      const reason = document.createElement("span");
      reason.className = "ui-menu-reason";
      reason.textContent = entry.disabledReason;
      btn.append(reason);
    }
  }
  nodes.set(btn, entry);
  return btn;
}

interface Layer {
  el: HTMLElement;
  nodes: Map<HTMLElement, RenderedEntry>;
}

function buildLayer(
  entries: readonly ContextMenuEntry[],
  label: string,
): Layer {
  const el = document.createElement("div");
  el.className = "ui-menu ui-menu-floating";
  el.setAttribute("role", "menu");
  el.setAttribute("aria-label", label);
  // Pressing a menu item must not move focus or collapse the editor selection.
  el.addEventListener("mousedown", (e) => e.preventDefault());
  const nodes = new Map<HTMLElement, RenderedEntry>();
  for (const entry of orderContextMenuEntries(entries)) {
    el.append(renderEntry(entry, nodes));
  }
  return { el, nodes };
}

/** First focusable entry in document order: a strip button or a menu item. */
function firstItem(el: HTMLElement): HTMLElement | null {
  return el.querySelector<HTMLElement>(
    `${STRIP_ITEM_SELECTOR}, ${MENU_ITEM_SELECTOR}`,
  );
}

interface Point {
  x: number;
  y: number;
}

/**
 * True when `pt` lies in the triangle from the pointer's previous position to
 * the near edge of the open submenu: the pointer is heading for the submenu,
 * so crossing other parents on the way must not swap it.
 */
function inAimCone(prev: Point | null, pt: Point, sub: HTMLElement): boolean {
  if (!prev) return false;
  const r = sub.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return false;
  const edgeX = prev.x <= r.left ? r.left : r.right;
  const a = { x: edgeX, y: r.top };
  const b = { x: edgeX, y: r.bottom };
  const side = (p: Point, q: Point, o: Point) =>
    (p.x - o.x) * (q.y - o.y) - (q.x - o.x) * (p.y - o.y);
  const d1 = side(pt, prev, a);
  const d2 = side(pt, a, b);
  const d3 = side(pt, b, prev);
  const neg = d1 < 0 || d2 < 0 || d3 < 0;
  const pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
}

/** The strip button each menu layer last had focused (Up from Cut returns to it). */
const lastStripButton = new WeakMap<HTMLElement, HTMLElement>();

/**
 * Up from the first item below a strip, or Down from the last item above one,
 * lands on the strip (its last-focused button). True when it handled the key.
 */
function enterStrip(layer: HTMLElement, e: KeyboardEvent): boolean {
  if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return false;
  const strip = layer.querySelector<HTMLElement>(".ui-menu-strip");
  if (!strip) return false;
  const items = Array.from(
    layer.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR),
  );
  const current = items.indexOf(
    layer.ownerDocument.activeElement as HTMLElement,
  );
  if (current < 0) return false;
  const follows = (i: HTMLElement) =>
    !!(strip.compareDocumentPosition(i) & Node.DOCUMENT_POSITION_FOLLOWING);
  const edge =
    e.key === "ArrowUp"
      ? follows(items[current]) &&
        (current === 0 || !follows(items[current - 1]))
      : !follows(items[current]) &&
        (current === items.length - 1 || follows(items[current + 1]));
  if (!edge) return false;
  const buttons = strip.querySelectorAll<HTMLElement>(STRIP_ITEM_SELECTOR);
  const target = lastStripButton.get(layer) ?? buttons[0];
  e.preventDefault();
  target?.focus();
  return true;
}

/** Arrow-key model of a strip: Left/Right/Home/End inside, Down and Up leave. */
function handleStripKeydown(
  layer: HTMLElement,
  current: HTMLElement,
  e: KeyboardEvent,
): void {
  const buttons = Array.from(
    layer.querySelectorAll<HTMLElement>(STRIP_ITEM_SELECTOR),
  );
  const at = buttons.indexOf(current);
  const items = Array.from(
    layer.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR),
  );
  const strip = current.closest(".ui-menu-strip") as HTMLElement;
  const after = items.filter(
    (i) => strip.compareDocumentPosition(i) & Node.DOCUMENT_POSITION_FOLLOWING,
  );
  const before = items.filter(
    (i) => strip.compareDocumentPosition(i) & Node.DOCUMENT_POSITION_PRECEDING,
  );
  let target: HTMLElement | undefined;
  switch (e.key) {
    case "ArrowRight":
      target = buttons[(at + 1) % buttons.length];
      break;
    case "ArrowLeft":
      target = buttons[(at - 1 + buttons.length) % buttons.length];
      break;
    case "Home":
      target = buttons[0];
      break;
    case "End":
      target = buttons[buttons.length - 1];
      break;
    case "ArrowDown":
      target = after[0] ?? items[0];
      break;
    case "ArrowUp":
      // The item above the strip; wrap to the last when the strip is first.
      target = before[before.length - 1] ?? items[items.length - 1];
      break;
    default:
      return;
  }
  e.preventDefault();
  target?.focus();
}

/**
 * Open a context menu at a viewport point. Escape, an outside press, Tab and
 * item selection close it.
 */
export function openContextMenu(
  point: { x: number; y: number },
  entries: readonly ContextMenuEntry[],
  opts: OpenContextMenuOptions,
): ContextMenuHandle {
  const root = buildLayer(entries, opts.label);
  let closed = false;
  let disposeRoot = () => {};
  let disposeExclusive = () => {};
  let sub: {
    layer: Layer;
    trigger: HTMLElement;
    dispose: () => void;
  } | null = null;

  // Hover intent: a submenu opens or swaps only after the pointer rests, and
  // not at all while it moves towards the open submenu (aim cone).
  let hoverTimer: ReturnType<typeof setTimeout> | null = null;
  let lastPoint: Point | null = null;
  let prevPoint: Point | null = null;
  const cancelHover = () => {
    if (hoverTimer === null) return;
    clearTimeout(hoverTimer);
    hoverTimer = null;
  };
  const trackPointer = (e: MouseEvent) => {
    const pt = { x: e.clientX, y: e.clientY };
    if (lastPoint && lastPoint.x === pt.x && lastPoint.y === pt.y) return;
    prevPoint = lastPoint;
    lastPoint = pt;
  };

  const closeSub = () => {
    if (!sub) return;
    sub.dispose();
    sub.layer.el.remove();
    sub.trigger.setAttribute("aria-expanded", "false");
    sub = null;
  };

  const close = () => {
    if (closed) return;
    closed = true;
    cancelHover();
    closeSub();
    doc.removeEventListener("keydown", onDocKey, true);
    doc.removeEventListener("mousedown", onDocDown, true);
    disposeExclusive();
    disposeRoot();
    root.el.remove();
    opts.onClose?.();
  };

  const doc = root.el.ownerDocument;
  const inside = (node: Node | null) =>
    !!node && (root.el.contains(node) || !!sub?.layer.el.contains(node));

  function onDocKey(e: KeyboardEvent): void {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    if (sub && sub.layer.el.contains(doc.activeElement)) {
      const trigger = sub.trigger;
      closeSub();
      trigger.focus();
      return;
    }
    opts.restoreFocus?.();
    close();
  }

  function onDocDown(e: MouseEvent): void {
    if (!inside(e.target as Node | null)) close();
  }

  const openSub = (
    trigger: HTMLElement,
    entry: SubmenuEntry,
    focusFirst: boolean,
  ) => {
    if (sub?.trigger === trigger) {
      if (focusFirst) firstItem(sub.layer.el)?.focus();
      return;
    }
    closeSub();
    const layer = buildLayer(entry.items, entry.label);
    wire(layer, true);
    doc.body.appendChild(layer.el);
    const dispose = showFloating(layer.el, trigger, {
      placement: "right-start",
      offset: SUBMENU_GAP,
    });
    trigger.setAttribute("aria-expanded", "true");
    sub = { layer, trigger, dispose };
    if (focusFirst) firstItem(layer.el)?.focus();
  };

  const select = (entry: MenuItemEntry) => {
    opts.restoreFocus?.();
    close();
    entry.onSelect?.(entry);
  };

  function wire(layer: Layer, isSub: boolean): void {
    const itemOf = (target: EventTarget | null) => {
      const node = (target as Element | null)?.closest<HTMLElement>(
        `.ui-menu-item, ${STRIP_ITEM_SELECTOR}`,
      );
      return node ? { node, entry: layer.nodes.get(node) } : null;
    };

    layer.el.addEventListener("click", (e) => {
      // The editor closes its menus on any document click; keep this one's
      // own handling authoritative.
      e.stopPropagation();
      const hit = itemOf(e.target);
      if (!hit?.entry || hit.node.getAttribute("aria-disabled") === "true") {
        return;
      }
      if (hit.entry.type === "submenu") {
        openSub(hit.node, hit.entry, e.detail === 0);
        return;
      }
      select(hit.entry);
    });

    layer.el.addEventListener("mousemove", trackPointer);

    layer.el.addEventListener("mouseover", (e) => {
      trackPointer(e);
      if (isSub) {
        // The pointer reached the submenu: any pending swap is moot.
        cancelHover();
        return;
      }
      const hit = itemOf(e.target);
      if (!hit?.entry) return;
      const opens =
        hit.entry.type === "submenu" &&
        hit.node.getAttribute("aria-disabled") !== "true";
      if (opens && sub?.trigger === hit.node) {
        cancelHover();
        return;
      }
      if (!opens && !sub) {
        cancelHover();
        return;
      }
      cancelHover();
      // Inside the aim cone the pointer is probably heading for the open
      // submenu: wait longer, but still re-check so a pointer that rests on
      // another parent wins (reaching the submenu cancels this timer).
      const inCone =
        !!sub &&
        inAimCone(prevPoint, { x: e.clientX, y: e.clientY }, sub.layer.el);
      const entry = hit.entry;
      const node = hit.node;
      hoverTimer = setTimeout(
        () => {
          hoverTimer = null;
          if (closed) return;
          if (opens && entry.type === "submenu") openSub(node, entry, false);
          else closeSub();
        },
        inCone ? SUBMENU_AIM_DELAY_MS : SUBMENU_OPEN_DELAY_MS,
      );
    });

    layer.el.addEventListener("keydown", (e) => {
      if (e.key === "Tab") {
        e.preventDefault();
        opts.restoreFocus?.();
        close();
        return;
      }
      const stripItem = (e.target as Element | null)?.closest<HTMLElement>(
        STRIP_ITEM_SELECTOR,
      );
      if (stripItem) {
        handleStripKeydown(layer.el, stripItem, e);
        return;
      }
      const hit = itemOf(e.target);
      if (
        !isSub &&
        e.key === "ArrowRight" &&
        hit?.entry?.type === "submenu" &&
        hit.node.getAttribute("aria-disabled") !== "true"
      ) {
        e.preventDefault();
        openSub(hit.node, hit.entry, true);
        return;
      }
      if (isSub && e.key === "ArrowLeft") {
        e.preventDefault();
        const trigger = sub?.trigger;
        closeSub();
        trigger?.focus();
        return;
      }
      if (enterStrip(layer.el, e)) return;
      handleMenuKeydown(layer.el, e);
    });

    layer.el.addEventListener("focusin", (e) => {
      const btn = (e.target as Element | null)?.closest<HTMLElement>(
        STRIP_ITEM_SELECTOR,
      );
      if (btn) lastStripButton.set(layer.el, btn);
    });
  }

  wire(root, false);
  doc.body.appendChild(root.el);
  disposeRoot = showFloating(root.el, point, {
    placement: "bottom-start",
    offset: 0,
    themeOrigin: opts.origin ?? null,
  });
  disposeExclusive = activateExclusive({ anchor: point, close, el: root.el });
  doc.addEventListener("keydown", onDocKey, true);
  doc.addEventListener("mousedown", onDocDown, true);
  firstItem(root.el)?.focus();

  return { el: root.el, close, isOpen: () => !closed };
}
