/** Flow UI overlay primitives as DOM builders: menu, popover, hover card and
 * tooltip. React components in `src/webview/components/` reuse the same
 * classes and helpers so both paths behave identically. */
import { createMenuIcon, createSwatch } from "./uiDomButtons";
import { activateExclusive, closeExclusiveFor } from "./exclusiveOverlay";
import { applyThemeScope } from "../shared/flowTheme";

export type Placement =
  | "bottom"
  | "bottom-start"
  | "bottom-end"
  | "top"
  | "top-start"
  | "top-end"
  | "right-start"
  | "left-start";

/** An element to anchor to, or a viewport point (context menus). */
export type FloatAnchor = Element | { x: number; y: number };

export interface FloatOptions {
  placement?: Placement;
  /** Gap between anchor and floating element, in px. */
  offset?: number;
  /** Viewport edge padding used when clamping, in px. */
  margin?: number;
  /** Invoking element when the anchor is a point; the overlay copies its scope. */
  themeOrigin?: Element | null;
}

const DEFAULT_OFFSET = 4;
const DEFAULT_MARGIN = 8;

let floatCounter = 0;

function isPoint(a: FloatAnchor): a is { x: number; y: number } {
  return !(a instanceof Element);
}

function supportsAnchorPositioning(): boolean {
  return (
    typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    CSS.supports("position-area", "bottom")
  );
}

type Rect = Pick<
  DOMRect,
  "top" | "left" | "right" | "bottom" | "width" | "height"
>;

function anchorRect(a: FloatAnchor): Rect {
  if (isPoint(a)) {
    return {
      top: a.y,
      left: a.x,
      right: a.x,
      bottom: a.y,
      width: 0,
      height: 0,
    };
  }
  return a.getBoundingClientRect();
}

function flipPlacement(p: Placement): Placement {
  if (p.startsWith("bottom")) return p.replace("bottom", "top") as Placement;
  if (p.startsWith("top")) return p.replace("top", "bottom") as Placement;
  if (p.startsWith("right")) return p.replace("right", "left") as Placement;
  return p.replace("left", "right") as Placement;
}

function computeCoords(
  rect: Rect,
  size: { width: number; height: number },
  placement: Placement,
  offset: number,
): { top: number; left: number } {
  const [side, align = "center"] = placement.split("-") as [
    string,
    string | undefined,
  ];
  let top: number;
  let left: number;
  if (side === "bottom" || side === "top") {
    top =
      side === "bottom"
        ? rect.bottom + offset
        : rect.top - size.height - offset;
    if (align === "start") left = rect.left;
    else if (align === "end") left = rect.right - size.width;
    else left = rect.left + rect.width / 2 - size.width / 2;
  } else {
    left =
      side === "right" ? rect.right + offset : rect.left - size.width - offset;
    top = rect.top;
  }
  return { top, left };
}

function overflows(
  c: { top: number; left: number },
  size: { width: number; height: number },
  vw: number,
  vh: number,
): boolean {
  return (
    c.top < 0 ||
    c.left < 0 ||
    c.top + size.height > vh ||
    c.left + size.width > vw
  );
}

/**
 * JS placement fallback: fixed position under/over the anchor, flipped to the
 * opposite side when the preferred side overflows, then clamped to the
 * viewport. Returns the placement actually used.
 */
export function positionFloating(
  el: HTMLElement,
  anchor: FloatAnchor,
  opts: FloatOptions = {},
): Placement {
  const placement = opts.placement ?? "bottom-start";
  const offset = opts.offset ?? DEFAULT_OFFSET;
  const margin = opts.margin ?? DEFAULT_MARGIN;
  const rect = anchorRect(anchor);
  const size = { width: el.offsetWidth, height: el.offsetHeight };
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let used = placement;
  let coords = computeCoords(rect, size, used, offset);
  if (overflows(coords, size, vw, vh)) {
    const flipped = flipPlacement(used);
    const alt = computeCoords(rect, size, flipped, offset);
    if (!overflows(alt, size, vw, vh)) {
      used = flipped;
      coords = alt;
    }
  }
  const maxLeft = Math.max(margin, vw - size.width - margin);
  const maxTop = Math.max(margin, vh - size.height - margin);
  el.style.position = "fixed";
  el.style.inset = "auto";
  el.style.margin = "0";
  el.style.left = `${Math.min(Math.max(coords.left, margin), maxLeft)}px`;
  el.style.top = `${Math.min(Math.max(coords.top, margin), maxTop)}px`;
  el.dataset.placement = used;
  el.dataset.floatMode = "js";
  return used;
}

/** Show `el` as a floating top-layer layer next to `anchor` (CSS anchor
 * positioning when supported, JS fallback otherwise) and keep it positioned. */
export function showFloating(
  el: HTMLElement,
  anchor: FloatAnchor,
  opts: FloatOptions = {},
): () => void {
  const doc = el.ownerDocument;
  if (!el.isConnected) doc.body.appendChild(el);
  applyThemeScope(el, !isPoint(anchor) ? anchor : (opts.themeOrigin ?? null));
  if (!el.hasAttribute("popover")) el.setAttribute("popover", "manual");
  el.dataset.open = "true";
  if (typeof el.showPopover === "function") {
    try {
      if (!el.matches(":popover-open")) el.showPopover();
    } catch {
      // Not connected or already shown; the data-open fallback still displays it.
    }
  }

  const useCss = !isPoint(anchor) && supportsAnchorPositioning();
  let anchorName = "";
  const reposition = () => {
    if (useCss) return;
    positionFloating(el, anchor, opts);
  };

  if (useCss) {
    anchorName = `--ui-anchor-${++floatCounter}`;
    (anchor as HTMLElement).style.setProperty("anchor-name", anchorName);
    el.style.setProperty("position-anchor", anchorName);
    el.style.setProperty(
      "--ui-float-offset",
      `${opts.offset ?? DEFAULT_OFFSET}px`,
    );
    el.dataset.placement = opts.placement ?? "bottom-start";
    el.dataset.floatMode = "css";
  } else {
    reposition();
  }

  const win = doc.defaultView ?? window;
  win.addEventListener("resize", reposition);
  win.addEventListener("scroll", reposition, true);
  return () => {
    win.removeEventListener("resize", reposition);
    win.removeEventListener("scroll", reposition, true);
    // A second float may have re-anchored to the same element since (a
    // picker opened from a menu item on the menu's trigger); keep its name.
    if (useCss) {
      const style = (anchor as HTMLElement).style;
      if (style.getPropertyValue("anchor-name") === anchorName) {
        style.removeProperty("anchor-name");
      }
    }
    delete el.dataset.open;
    if (typeof el.hidePopover === "function") {
      try {
        if (el.matches(":popover-open")) el.hidePopover();
      } catch {
        // Already hidden.
      }
    }
  };
}

/** Close on Escape (capture, stops propagation) and on a press outside. */
export function bindDismiss(
  el: HTMLElement,
  opts: {
    anchor?: Element | null;
    onClose: () => void;
    outsideClick?: boolean;
  },
): () => void {
  const doc = el.ownerDocument;
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    e.preventDefault();
    opts.onClose();
  };
  const onDown = (e: Event) => {
    const t = e.target as Node | null;
    if (t && (el.contains(t) || opts.anchor?.contains(t))) return;
    opts.onClose();
  };
  doc.addEventListener("keydown", onKey, true);
  if (opts.outsideClick !== false)
    doc.addEventListener("mousedown", onDown, true);
  return () => {
    doc.removeEventListener("keydown", onKey, true);
    doc.removeEventListener("mousedown", onDown, true);
  };
}

// ── Menu ──────────────────────────────────────────────────────────────────

interface MenuEntryBase {
  id?: string;
}

export interface MenuItemEntry extends MenuEntryBase {
  type: "item" | "checkbox" | "radio";
  label: string;
  /** Codicon name without the `codicon-` prefix, e.g. `"copy"`. */
  icon?: string;
  /** Optional colour swatch shown before the label (e.g. fixed presets). */
  // Sits after any icon/check slot in both menu builders.
  swatch?: { fill: string; stroke?: string };
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  /** Shown as the tooltip of a disabled item. */
  disabledReason?: string;
  /** Checkbox and radio items. */
  checked?: boolean;
  /** Radio items sharing a group uncheck each other. */
  group?: string;
  /** Keep the menu open after selection. */
  keepOpen?: boolean;
  onSelect?: (entry: MenuItemEntry) => void;
}

interface MenuSeparatorEntry extends MenuEntryBase {
  type: "separator";
}

interface MenuLabelEntry extends MenuEntryBase {
  type: "label";
  label: string;
}

export type MenuEntry = MenuItemEntry | MenuSeparatorEntry | MenuLabelEntry;

export const MENU_ITEM_SELECTOR = '.ui-menu-item:not([aria-disabled="true"])';

export function menuItemRole(
  type: MenuItemEntry["type"],
): "menuitem" | "menuitemcheckbox" | "menuitemradio" {
  if (type === "checkbox") return "menuitemcheckbox";
  if (type === "radio") return "menuitemradio";
  return "menuitem";
}

export function menuItemClass(entry: MenuItemEntry): string {
  return entry.danger ? "ui-menu-item ui-menu-item-danger" : "ui-menu-item";
}

/** Destructive items go last behind one separator; no leading/trailing/repeated separators. */
export function orderMenuEntries(entries: readonly MenuEntry[]): MenuEntry[] {
  const isDanger = (e: MenuEntry) =>
    e.type !== "separator" && e.type !== "label" && !!e.danger;
  const safe = entries.filter((e) => !isDanger(e));
  const danger = entries.filter(isDanger);
  const merged: MenuEntry[] = danger.length
    ? [...safe, { type: "separator" }, ...danger]
    : safe;
  const out: MenuEntry[] = [];
  for (const e of merged) {
    if (e.type === "separator") {
      const prev = out[out.length - 1];
      if (!prev || prev.type === "separator") continue;
    }
    out.push(e);
  }
  while (out.length && out[out.length - 1].type === "separator") out.pop();
  return out;
}

function focusItem(items: HTMLElement[], index: number): void {
  items[index]?.focus();
}

/** Arrow/Home/End/typeahead navigation for a `role="menu"`. Returns true if handled. */
export function handleMenuKeydown(
  menu: HTMLElement,
  e: KeyboardEvent,
): boolean {
  const items = Array.from(
    menu.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR),
  );
  if (!items.length) return false;
  const current = items.indexOf(
    menu.ownerDocument.activeElement as HTMLElement,
  );
  switch (e.key) {
    case "ArrowDown":
      focusItem(items, current < 0 ? 0 : (current + 1) % items.length);
      break;
    case "ArrowUp":
      focusItem(
        items,
        current < 0
          ? items.length - 1
          : (current - 1 + items.length) % items.length,
      );
      break;
    case "Home":
      focusItem(items, 0);
      break;
    case "End":
      focusItem(items, items.length - 1);
      break;
    default: {
      if (
        e.key.length !== 1 ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.key === " "
      ) {
        return false;
      }
      const ch = e.key.toLowerCase();
      const ordered = [
        ...items.slice(current + 1),
        ...items.slice(0, current + 1),
      ];
      const hit = ordered.find((i) =>
        i.textContent?.trim().toLowerCase().startsWith(ch),
      );
      if (!hit) return false;
      hit.focus();
    }
  }
  e.preventDefault();
  return true;
}

/** Build one item/separator/label node (no behaviour attached). */
function buildMenuEntryNode(entry: MenuEntry): HTMLElement {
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
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = menuItemClass(entry);
  btn.setAttribute("role", menuItemRole(entry.type));
  btn.tabIndex = -1;
  if (entry.type !== "item") {
    btn.setAttribute("aria-checked", entry.checked ? "true" : "false");
    btn.append(createMenuIcon("check"));
    if (entry.group) btn.dataset.group = entry.group;
  } else if (entry.icon) {
    btn.append(createMenuIcon(entry.icon));
  }
  // Preset swatches render through one shared helper so React and DOM menus
  // stay identical; swatches sit after the icon/check and before the label.
  if (entry.swatch) btn.append(createSwatch(entry.swatch));
  const text = document.createElement("span");
  text.className = "ui-menu-text";
  text.textContent = entry.label;
  btn.append(text);
  if (entry.shortcut) {
    const kbd = document.createElement("span");
    kbd.className = "ui-menu-shortcut";
    kbd.textContent = entry.shortcut;
    btn.append(kbd);
  }
  if (entry.disabled) {
    btn.setAttribute("aria-disabled", "true");
    if (entry.disabledReason) btn.title = entry.disabledReason;
  }
  if (entry.id) btn.dataset.id = entry.id;
  return btn;
}

export interface CreateMenuOptions {
  label?: string;
  /** Called after an enabled item is chosen (before `onClose`). */
  onClose?: () => void;
  /** Skip danger-last reordering. */
  keepOrder?: boolean;
}

export interface MenuHandle {
  el: HTMLElement;
}

/** Build a `role="menu"` element wired for keyboard navigation and selection. */
export function createMenu(
  entries: readonly MenuEntry[],
  opts: CreateMenuOptions = {},
): MenuHandle {
  const menu = document.createElement("div");
  menu.className = "ui-menu";
  menu.setAttribute("role", "menu");
  if (opts.label) menu.setAttribute("aria-label", opts.label);

  const list = opts.keepOrder ? [...entries] : orderMenuEntries(entries);
  const byNode = new Map<HTMLElement, MenuItemEntry>();
  for (const entry of list) {
    const node = buildMenuEntryNode(entry);
    if (entry.type !== "separator" && entry.type !== "label")
      byNode.set(node, entry);
    menu.append(node);
  }

  menu.addEventListener("keydown", (e) => {
    if (e.key === "Tab") {
      opts.onClose?.();
      return;
    }
    handleMenuKeydown(menu, e);
  });
  menu.addEventListener("click", (e) => {
    const node = (e.target as HTMLElement).closest<HTMLElement>(
      ".ui-menu-item",
    );
    const entry = node && byNode.get(node);
    if (!node || !entry || node.getAttribute("aria-disabled") === "true")
      return;
    if (entry.type === "checkbox") {
      node.setAttribute(
        "aria-checked",
        node.getAttribute("aria-checked") === "true" ? "false" : "true",
      );
    } else if (entry.type === "radio") {
      for (const [other, o] of byNode) {
        if (o.type === "radio" && o.group === entry.group) {
          other.setAttribute("aria-checked", other === node ? "true" : "false");
        }
      }
    }
    entry.onSelect?.(entry);
    if (!entry.keepOpen) opts.onClose?.();
  });
  return { el: menu };
}

export interface OpenMenuOptions extends FloatOptions {
  label?: string;
  onClose?: () => void;
  keepOrder?: boolean;
  container?: HTMLElement;
}

export interface OpenMenuHandle {
  el: HTMLElement;
  close: () => void;
}

/** Open a floating menu next to `anchor`; Escape, outside press, Tab and selection close it, restoring focus. */
export function openMenu(
  anchor: FloatAnchor,
  entries: readonly MenuEntry[],
  opts: OpenMenuOptions = {},
): OpenMenuHandle {
  const previous = closeExclusiveFor(anchor);
  if (previous) {
    return {
      el: previous.el ?? document.createElement("div"),
      close: () => {},
    };
  }
  let closed = false;
  let disposeExclusive = () => {};
  let disposeFloat = () => {};
  let disposeDismiss = () => {};
  const close = () => {
    if (closed) return;
    closed = true;
    disposeExclusive();
    disposeDismiss();
    disposeFloat();
    el.remove();
    if (!isPoint(anchor)) {
      anchor.setAttribute("aria-expanded", "false");
      if (anchor instanceof HTMLElement) anchor.focus();
    }
    opts.onClose?.();
  };
  const { el } = createMenu(entries, {
    label: opts.label,
    keepOrder: opts.keepOrder,
    onClose: close,
  });
  el.classList.add("ui-menu-floating");
  (opts.container ?? document.body).appendChild(el);
  disposeFloat = showFloating(el, anchor, opts);
  disposeDismiss = bindDismiss(el, {
    anchor: isPoint(anchor) ? null : anchor,
    onClose: close,
  });
  disposeExclusive = activateExclusive({ anchor, close, el });
  if (!isPoint(anchor)) anchor.setAttribute("aria-expanded", "true");
  el.querySelector<HTMLElement>(MENU_ITEM_SELECTOR)?.focus();
  return { el, close };
}

// ── Popover ───────────────────────────────────────────────────────────────

export interface CreatePopoverOptions extends FloatOptions {
  anchor: FloatAnchor;
  /** Accessible name. */
  label?: string;
  role?: string;
  onClose?: () => void;
  container?: HTMLElement;
  /** Extra class, e.g. `ui-hovercard`. */
  className?: string;
  /** Close on a press outside. Default true. */
  outsideClick?: boolean;
  /** Join the one-at-a-time click-opened layers. Default true. */
  exclusive?: boolean;
}

export interface PopoverHandle {
  el: HTMLElement;
  readonly isOpen: boolean;
  open: () => void;
  close: () => void;
  toggle: () => void;
  destroy: () => void;
}

/** An anchored, non-modal popover. `el` is yours to fill with content. */
export function createPopover(opts: CreatePopoverOptions): PopoverHandle {
  const el = document.createElement("div");
  el.className = opts.className ? `ui-popover ${opts.className}` : "ui-popover";
  el.setAttribute("role", opts.role ?? "dialog");
  if (opts.label) el.setAttribute("aria-label", opts.label);
  el.setAttribute("popover", "manual");

  let isOpen = false;
  let disposeExclusive = () => {};
  let disposeFloat = () => {};
  let disposeDismiss = () => {};

  const close = () => {
    if (!isOpen) return;
    isOpen = false;
    disposeExclusive();
    disposeExclusive = () => {};
    disposeDismiss();
    disposeFloat();
    if (!isPoint(opts.anchor))
      opts.anchor.setAttribute("aria-expanded", "false");
    opts.onClose?.();
  };
  const open = () => {
    if (isOpen) return;
    isOpen = true;
    (opts.container ?? document.body).appendChild(el);
    disposeFloat = showFloating(el, opts.anchor, opts);
    disposeDismiss = bindDismiss(el, {
      anchor: isPoint(opts.anchor) ? null : opts.anchor,
      onClose: close,
      outsideClick: opts.outsideClick,
    });
    disposeExclusive =
      opts.exclusive === false
        ? () => {}
        : activateExclusive({ anchor: opts.anchor, close, el });
    if (!isPoint(opts.anchor))
      opts.anchor.setAttribute("aria-expanded", "true");
  };
  return {
    el,
    get isOpen() {
      return isOpen;
    },
    open,
    close,
    toggle: () => (isOpen ? close() : open()),
    destroy: () => {
      close();
      el.remove();
    },
  };
}

// ── Hover card ────────────────────────────────────────────────────────────

export interface HoverCardOptions extends FloatOptions {
  /** Fill the card; called each time it opens. */
  render: (card: HTMLElement) => void;
  label?: string;
  openDelay?: number;
  closeDelay?: number;
}

export interface HoverCardHandle {
  close: () => void;
  destroy: () => void;
}

/** Preview card on hover/focus; moving onto the card keeps it open, Escape closes. */
export function attachHoverCard(
  trigger: HTMLElement,
  opts: HoverCardOptions,
): HoverCardHandle {
  const openDelay = opts.openDelay ?? 300;
  const closeDelay = opts.closeDelay ?? 150;
  const popover = createPopover({
    anchor: trigger,
    label: opts.label,
    role: "group",
    className: "ui-hovercard",
    placement: opts.placement ?? "bottom-start",
    offset: opts.offset,
    outsideClick: false,
    exclusive: false,
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const clear = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const scheduleOpen = () => {
    clear();
    timer = setTimeout(() => {
      popover.el.replaceChildren();
      opts.render(popover.el);
      popover.open();
    }, openDelay);
  };
  const scheduleClose = () => {
    clear();
    timer = setTimeout(popover.close, closeDelay);
  };
  const keepOpen = () => clear();
  trigger.addEventListener("mouseenter", scheduleOpen);
  trigger.addEventListener("mouseleave", scheduleClose);
  trigger.addEventListener("focusin", scheduleOpen);
  trigger.addEventListener("focusout", scheduleClose);
  popover.el.addEventListener("mouseenter", keepOpen);
  popover.el.addEventListener("mouseleave", scheduleClose);
  return {
    close: () => {
      clear();
      popover.close();
    },
    destroy: () => {
      clear();
      trigger.removeEventListener("mouseenter", scheduleOpen);
      trigger.removeEventListener("mouseleave", scheduleClose);
      trigger.removeEventListener("focusin", scheduleOpen);
      trigger.removeEventListener("focusout", scheduleClose);
      popover.destroy();
    },
  };
}

// ── Tooltip ───────────────────────────────────────────────────────────────

export interface TooltipOptions {
  placement?: Placement;
  delay?: number;
}

export interface TooltipHandle {
  setText: (text: string) => void;
  detach: () => void;
}

let tooltipEl: HTMLElement | null = null;
let tooltipOwner: HTMLElement | null = null;
let tooltipDispose: (() => void) | null = null;
let tooltipId = 0;

function hideTooltip(owner?: HTMLElement): void {
  if (owner && owner !== tooltipOwner) return;
  tooltipDispose?.();
  tooltipDispose = null;
  tooltipEl?.remove();
  tooltipOwner?.removeAttribute("aria-describedby");
  tooltipOwner = null;
}

/**
 * Show `text` in the shared `.ui-tooltip` when `el` is hovered or focused.
 * Replaces the CSS-only `data-tooltip` pseudo-element, which cannot flip at
 * viewport edges, is clipped by `overflow: hidden` ancestors and is invisible
 * to assistive technology. Keep an `aria-label` on icon-only controls.
 */
export function attachTooltip(
  el: HTMLElement,
  text: string,
  opts: TooltipOptions = {},
): TooltipHandle {
  let current = text;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const delay = opts.delay ?? 400;

  const show = () => {
    if (!current) return;
    hideTooltip();
    if (!tooltipEl) {
      tooltipEl = document.createElement("div");
      tooltipEl.className = "ui-tooltip";
      tooltipEl.setAttribute("role", "tooltip");
      tooltipEl.setAttribute("popover", "manual");
    }
    tooltipEl.id = `ui-tooltip-${++tooltipId}`;
    tooltipEl.textContent = current;
    document.body.appendChild(tooltipEl);
    tooltipOwner = el;
    el.setAttribute("aria-describedby", tooltipEl.id);
    tooltipDispose = showFloating(tooltipEl, el, {
      placement: opts.placement ?? "top",
    });
  };
  const onEnter = () => {
    clearTimeout(timer);
    timer = setTimeout(show, delay);
  };
  const onLeave = () => {
    clearTimeout(timer);
    hideTooltip(el);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") onLeave();
  };
  el.addEventListener("mouseenter", onEnter);
  el.addEventListener("mouseleave", onLeave);
  el.addEventListener("focusin", onEnter);
  el.addEventListener("focusout", onLeave);
  el.addEventListener("mousedown", onLeave);
  el.addEventListener("keydown", onKey);
  return {
    setText: (t) => {
      current = t;
      if (tooltipOwner === el && tooltipEl) tooltipEl.textContent = t;
    },
    detach: () => {
      clearTimeout(timer);
      hideTooltip(el);
      el.removeEventListener("mouseenter", onEnter);
      el.removeEventListener("mouseleave", onLeave);
      el.removeEventListener("focusin", onEnter);
      el.removeEventListener("focusout", onLeave);
      el.removeEventListener("mousedown", onLeave);
      el.removeEventListener("keydown", onKey);
    },
  };
}
