/**
 * Flow UI panel chrome as DOM builders: PanelShell, FloatingBar, SidePanel
 * and UnsavedBar. The React components in `src/webview/components/` render the
 * same class names, styled by `src/webview/shared/ui/{panel,popover,unsaved-bar}.css`.
 *
 * PanelShell slot map (left to right in the header; every slot element is
 * always present and carries `data-slot`, hidden while empty, so a control
 * never changes position between panels):
 *
 *   leading | title(+fileName) | primary ......... zoom | fit | export | help | overflow | actions
 *
 *   leading   a sidebar/outline toggle
 *   title     panel name, plus the muted file name
 *   primary   the panel's own main controls (page nav, find, search, mode)
 *   zoom      zoom out / in / reset
 *   fit       fit width / fit page / fit view
 *   export    export or download
 *   help      help / formula reference
 *   overflow  the "more actions" menu (data-driven, a Menu)
 *   actions   Cancel / Apply; the primary action goes last, on the right
 *
 * Below the header: `body` (the canvas) and `status` (an overlay for
 * loading/empty/error, e.g. a PanelStatus).
 */

import { createButton, createIcon } from "./uiDomButtons";
import type { MenuEntry } from "./uiDomOverlays";
import { createFlowStatusbar } from "../shared/flowStatusbar";
import { fileNameRestatesTitle } from "../shared/panelTitle";
import {
  attachPanelOverflow,
  type PanelOverflowDeclaration,
  type PanelOverflowHandle,
} from "./panelOverflow";

export type SlotContent = Node | readonly Node[] | null | undefined;

export const PANEL_SHELL_HEADER_SLOTS = [
  "leading",
  "title",
  "primary",
  "zoom",
  "fit",
  "export",
  "help",
  "overflow",
  "actions",
] as const;

export type PanelShellSlotName =
  (typeof PANEL_SHELL_HEADER_SLOTS)[number] | "body" | "status";

function setSlotContent(slot: HTMLElement, content: SlotContent): void {
  if (content == null) {
    slot.replaceChildren();
  } else {
    slot.replaceChildren(
      ...(Array.isArray(content) ? content : [content as Node]),
    );
  }
  slot.hidden = slot.childNodes.length === 0;
}

function div(className: string, slot?: string): HTMLDivElement {
  const d = document.createElement("div");
  d.className = className;
  if (slot) d.dataset.slot = slot;
  return d;
}

export const OVERFLOW_TRIGGER_LABEL = "More actions";

export type PanelShellHeaderSlot = Exclude<
  PanelShellSlotName,
  "body" | "status"
>;

export interface PanelShellDomItem extends PanelOverflowDeclaration {
  slot: PanelShellHeaderSlot;
  node: Node;
}

export interface PanelShellOptions {
  title: string;
  fileName?: string;
  /** Phosphor/codicon name shown as the panel's brand mark. */
  mark?: string;
  /** Small status pill next to the file name (Offline, Read only, …). */
  tag?: string;
  /** Accessible name of the whole panel. Defaults to `title`. */
  label?: string;
  leading?: SlotContent;
  primary?: SlotContent;
  zoom?: SlotContent;
  fit?: SlotContent;
  export?: SlotContent;
  help?: SlotContent;
  actions?: SlotContent;
  /** Declared measured-overflow items (ADR 0042). */
  items?: readonly PanelShellDomItem[];
  /** Entries of the "more actions" menu. Omit or leave empty for no trigger. */
  overflow?: readonly MenuEntry[];
  /** Show the overflow trigger/menu only when an action actually folded. */
  foldedOnlyMenu?: boolean;
  overflowLabel?: string;
  body?: SlotContent;
  status?: SlotContent;
  /** Surface-specific items placed in the shared Flow status bar's start slot. */
  statusStart?: Node | Node[] | null;
  /** Omit the theme picker and light/dark toggle (fixed-theme surfaces). */
  showThemeControls?: boolean;
}

export interface PanelShellHandle {
  el: HTMLElement;
  slots: Record<PanelShellSlotName, HTMLElement>;
  setTitle: (title: string, fileName?: string) => void;
  setMark: (mark?: string) => void;
  setTag: (tag?: string) => void;
  setOverflow: (entries: readonly MenuEntry[]) => void;
  setStatus: (content: SlotContent) => void;
  refreshOverflow: () => void;
  destroy: () => void;
}

export function createPanelShell(opts: PanelShellOptions): PanelShellHandle {
  const root = div("ui-panel-shell");
  root.setAttribute("role", "region");
  root.setAttribute("aria-label", opts.label ?? opts.title);

  const header = document.createElement("header");
  header.className = "ui-panel-shell-header";

  const slots = {} as Record<PanelShellSlotName, HTMLElement>;
  const make = (name: PanelShellSlotName, className: string) => {
    slots[name] = div(className, name);
    return slots[name];
  };

  const title = make("title", "ui-panel-shell-title");
  const markEl = document.createElement("span");
  markEl.className = "ui-panel-shell-mark";
  markEl.hidden = true;
  const nameEl = document.createElement("span");
  nameEl.className = "ui-panel-shell-name";
  const fileWrap = document.createElement("span");
  fileWrap.className = "ui-overflow-item";
  const fileEl = document.createElement("span");
  fileEl.className = "ui-panel-shell-file";
  fileWrap.append(fileEl);
  const tagEl = document.createElement("span");
  tagEl.className = "ui-panel-shell-tag";
  tagEl.hidden = true;
  title.append(markEl, nameEl, fileWrap, tagEl);

  const setMark = (mark?: string) => {
    markEl.replaceChildren();
    if (mark) markEl.appendChild(createIcon(mark, 16));
    markEl.hidden = !mark;
    root.dataset.mark = mark ?? "";
  };
  const setTag = (tag?: string) => {
    tagEl.textContent = tag ?? "";
    tagEl.hidden = !tag;
    root.dataset.tag = tag ?? "";
  };
  setMark(opts.mark);
  setTag(opts.tag);

  let overflowController: PanelOverflowHandle | null = null;

  const setTitle = (t: string, f?: string) => {
    nameEl.textContent = t;
    nameEl.title = f && !fileNameRestatesTitle(t, f) ? `${t} — ${f}` : t;
    const showFile = Boolean(f) && !fileNameRestatesTitle(t, f);
    fileEl.textContent = showFile ? (f ?? "") : "";
    fileEl.hidden = !showFile;
    fileWrap.hidden = !showFile;
    if (showFile) {
      fileEl.title = f ?? "";
      fileWrap.dataset.overflowItem = "__file";
    } else {
      fileEl.removeAttribute("title");
      delete fileWrap.dataset.overflowItem;
    }
  };
  setTitle(opts.title, opts.fileName);

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "ui-menu-trigger";
  trigger.setAttribute("aria-haspopup", "menu");
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute(
    "aria-label",
    opts.overflowLabel ?? OVERFLOW_TRIGGER_LABEL,
  );
  trigger.append(createIcon("ellipsis", 16));

  let overflow: readonly MenuEntry[] = opts.overflow ?? [];
  const declarations: PanelOverflowDeclaration[] = (opts.items ?? []).map(
    ({ node: _node, slot: _slot, ...decl }) => decl,
  );
  const itemWrappers = new Map<PanelShellHeaderSlot, HTMLElement[]>();
  for (const item of opts.items ?? []) {
    const wrapper = document.createElement("span");
    wrapper.className = "ui-overflow-item";
    wrapper.dataset.overflowItem = item.id;
    wrapper.append(item.node);
    const list = itemWrappers.get(item.slot) ?? [];
    list.push(wrapper);
    itemWrappers.set(item.slot, list);
  }

  const content: Partial<Record<PanelShellSlotName, SlotContent>> = {
    leading: opts.leading,
    primary: opts.primary,
    zoom: opts.zoom,
    fit: opts.fit,
    export: opts.export,
    help: opts.help,
    actions: opts.actions,
  };
  for (const name of PANEL_SHELL_HEADER_SLOTS) {
    if (name === "title") continue;
    const className =
      name === "primary" || name === "actions" || name === "leading"
        ? `ui-panel-shell-${name}`
        : name === "overflow"
          ? "ui-panel-shell-overflow"
          : "ui-panel-shell-group";
    make(name, className);
    if (name === "overflow") {
      slots.overflow.append(trigger);
    } else if (opts.items && itemWrappers.has(name)) {
      setSlotContent(slots[name], itemWrappers.get(name) ?? null);
    } else if (opts.items) {
      setSlotContent(slots[name], null);
    } else {
      setSlotContent(slots[name], content[name]);
    }
  }
  const updateTriggerVisibility = () => {
    const hasFoldable =
      !opts.foldedOnlyMenu &&
      declarations.some((d) => d.tier !== "commit" && !d.hideInMenu);
    const hasAux = overflow.length > 0;
    slots.overflow.hidden = !(hasFoldable || hasAux);
    trigger.hidden = slots.overflow.hidden;
  };
  const setOverflow = (entries: readonly MenuEntry[]) => {
    overflow = entries;
    updateTriggerVisibility();
    overflowController?.refresh();
  };
  updateTriggerVisibility();

  for (const name of PANEL_SHELL_HEADER_SLOTS) header.append(slots[name]);

  const setStatus = (c: SlotContent) => {
    setSlotContent(slots.status, c);
    root.dataset.status = String(!slots.status.hidden);
  };
  make("body", "ui-panel-shell-body");
  setSlotContent(slots.body, opts.body);
  make("status", "ui-panel-shell-status");
  setStatus(opts.status);

  const statusbarSlot = div("flow-statusbar-slot");
  const statusbar = createFlowStatusbar({
    showThemeControls: opts.showThemeControls,
    start: opts.statusStart ?? undefined,
  });
  statusbarSlot.append(statusbar.el);

  root.append(header, slots.body, slots.status, statusbarSlot);

  const controller = attachPanelOverflow({
    header,
    trigger,
    triggerSlot: slots.overflow,
    foldedOnlyMenu: opts.foldedOnlyMenu,
    declarations: () => declarations,
    auxiliary: () => overflow,
    overflowLabel: opts.overflowLabel,
  });
  overflowController = controller;

  const setTitleAndRefresh = (t: string, f?: string) => {
    setTitle(t, f);
    updateTriggerVisibility();
    controller.refresh();
  };

  return {
    el: root,
    slots,
    setTitle: setTitleAndRefresh,
    setMark,
    setTag,
    setOverflow,
    setStatus,
    refreshOverflow: () => controller.refresh(),
    destroy: () => {
      controller.destroy();
      statusbar.destroy();
    },
  };
}

// ── Toolbar navigation ────────────────────────────────────────────────────

/** Left/Right/Home/End across the enabled buttons of a `role="toolbar"`. */
export function handleToolbarKeydown(
  bar: HTMLElement,
  e: KeyboardEvent,
): boolean {
  const items = Array.from(
    bar.querySelectorAll<HTMLElement>(
      "button:not(:disabled), [role='button']:not([aria-disabled='true'])",
    ),
  );
  if (!items.length) return false;
  const cur = items.indexOf(bar.ownerDocument.activeElement as HTMLElement);
  let next: number;
  switch (e.key) {
    case "ArrowRight":
      next = cur < 0 ? 0 : (cur + 1) % items.length;
      break;
    case "ArrowLeft":
      next =
        cur < 0 ? items.length - 1 : (cur - 1 + items.length) % items.length;
      break;
    case "Home":
      next = 0;
      break;
    case "End":
      next = items.length - 1;
      break;
    default:
      return false;
  }
  items[next].focus();
  e.preventDefault();
  return true;
}

// ── FloatingBar ───────────────────────────────────────────────────────────

export type FloatingBarPosition = "inline" | "top" | "bottom";

export interface FloatingBarOptions {
  /** Accessible name of the toolbar. */
  label: string;
  /** `inline` leaves placement to the caller (e.g. `showFloating`). */
  position?: FloatingBarPosition;
  children?: SlotContent;
}

export function floatingBarClass(
  position: FloatingBarPosition = "inline",
): string {
  return `ui-floating-bar ui-floating-bar-${position}`;
}

export function createFloatingBar(opts: FloatingBarOptions): HTMLElement {
  const bar = div(floatingBarClass(opts.position));
  bar.setAttribute("role", "toolbar");
  bar.setAttribute("aria-label", opts.label);
  setSlotContent(bar, opts.children);
  bar.hidden = false;
  bar.addEventListener("keydown", (e) => {
    handleToolbarKeydown(bar, e);
  });
  return bar;
}

// ── UnsavedBar ────────────────────────────────────────────────────────────

/** A further bar action, rendered between the discard and the primary. */
export interface UnsavedBarAction {
  label: string;
  onClick: () => void;
  /** "ghost" (default) or "danger" for a destructive action. */
  variant?: "ghost" | "danger";
  icon?: string;
  testId?: string;
}

export interface UnsavedBarOptions {
  message: string;
  primaryLabel: string;
  onPrimary: () => void;
  /** Omit for a bar with no discard button. */
  onDiscard?: () => void;
  discardLabel?: string;
  /** Discard throws the draft away, so it is red (default true). */
  discardDanger?: boolean;
  /** Further ghost actions before the primary (spec 142 review bars). */
  actions?: readonly UnsavedBarAction[];
  testId?: string;
  primaryTestId?: string;
}

/**
 * DOM twin of `components/UnsavedBar.tsx`: message, then a ghost discard and
 * one primary, last on the right. Placement is up to the caller.
 */
export function createUnsavedBar(opts: UnsavedBarOptions): HTMLElement {
  const bar = div("ui-unsaved-bar");
  bar.setAttribute("role", "status");
  if (opts.testId) bar.dataset.testid = opts.testId;
  const message = document.createElement("span");
  message.className = "ui-unsaved-bar-message";
  message.textContent = opts.message;
  const actions = div("ui-unsaved-bar-actions");
  const primary = createButton({
    label: opts.primaryLabel,
    variant: "primary",
    onClick: () => opts.onPrimary(),
  });
  if (opts.primaryTestId) primary.dataset.testid = opts.primaryTestId;
  const { onDiscard } = opts;
  if (onDiscard) {
    const discardDanger = opts.discardDanger !== false;
    actions.append(
      createButton({
        label: opts.discardLabel ?? "Discard",
        variant: discardDanger ? "danger" : "ghost",
        iconStart: discardDanger ? "trash" : undefined,
        onClick: () => onDiscard(),
      }),
    );
  }
  for (const action of opts.actions ?? []) {
    const button = createButton({
      label: action.label,
      variant: action.variant ?? "ghost",
      iconStart:
        action.variant === "danger" ? (action.icon ?? "trash") : action.icon,
      onClick: () => action.onClick(),
    });
    if (action.testId) button.dataset.testid = action.testId;
    actions.append(button);
  }
  actions.append(primary);
  bar.append(message, actions);
  return bar;
}

// ── SidePanel ─────────────────────────────────────────────────────────────

export type SidePanelSide = "left" | "right";

export const SIDE_PANEL_DEFAULT_WIDTH = 320;
export const SIDE_PANEL_MIN_WIDTH = 240;
export const SIDE_PANEL_MAX_WIDTH = 640;
const RESIZE_STEP = 16;

/**
 * Wire a drag/keyboard resize handle. Dragging toward the editor widens the
 * panel (direction depends on `side`). Returns an unbind function.
 */
export function bindSidePanelResizer(
  handle: HTMLElement,
  panel: HTMLElement,
  opts: { side: SidePanelSide; min?: number; max?: number },
): () => void {
  const min = opts.min ?? SIDE_PANEL_MIN_WIDTH;
  const max = opts.max ?? SIDE_PANEL_MAX_WIDTH;
  const sign = opts.side === "right" ? -1 : 1;
  const apply = (w: number) => {
    const width = Math.round(Math.min(max, Math.max(min, w)));
    panel.style.setProperty("--ui-side-panel-width", `${width}px`);
    handle.setAttribute("aria-valuenow", String(width));
    return width;
  };
  const current = () =>
    Number.parseInt(handle.getAttribute("aria-valuenow") ?? "", 10) ||
    SIDE_PANEL_DEFAULT_WIDTH;

  const onDown = (e: MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = current();
    const onMove = (m: MouseEvent) =>
      apply(startW + sign * (m.clientX - startX));
    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const dir = e.key === "ArrowRight" ? 1 : -1;
    apply(current() + sign * dir * RESIZE_STEP);
  };
  handle.addEventListener("mousedown", onDown);
  handle.addEventListener("keydown", onKey);
  return () => {
    handle.removeEventListener("mousedown", onDown);
    handle.removeEventListener("keydown", onKey);
  };
}

export interface SidePanelOptions {
  title: string;
  side?: SidePanelSide;
  onClose?: () => void;
  resizable?: boolean;
  closeLabel?: string;
  /** Extra header controls, left of the close button. */
  actions?: SlotContent;
  body?: SlotContent;
  footer?: SlotContent;
}

export interface SidePanelHandle {
  el: HTMLElement;
  body: HTMLElement;
  destroy: () => void;
}

export function sidePanelClass(side: SidePanelSide = "right"): string {
  return `ui-side-panel ui-side-panel-${side}`;
}

export function createSidePanel(opts: SidePanelOptions): SidePanelHandle {
  const side = opts.side ?? "right";
  const panel = document.createElement("aside");
  panel.className = sidePanelClass(side);
  panel.setAttribute("aria-label", opts.title);

  const unbinds: Array<() => void> = [];
  if (opts.resizable) {
    const handle = div("ui-side-panel-resizer");
    handle.setAttribute("role", "separator");
    handle.setAttribute("aria-orientation", "vertical");
    handle.setAttribute("aria-label", "Resize panel");
    handle.setAttribute("aria-valuemin", String(SIDE_PANEL_MIN_WIDTH));
    handle.setAttribute("aria-valuemax", String(SIDE_PANEL_MAX_WIDTH));
    handle.setAttribute("aria-valuenow", String(SIDE_PANEL_DEFAULT_WIDTH));
    handle.tabIndex = 0;
    panel.append(handle);
    unbinds.push(bindSidePanelResizer(handle, panel, { side }));
  }

  const header = document.createElement("header");
  header.className = "ui-side-panel-header";
  const h = document.createElement("h2");
  h.className = "ui-side-panel-title";
  h.textContent = opts.title;
  const actions = div("ui-side-panel-actions");
  setSlotContent(actions, opts.actions);
  const close = document.createElement("button");
  close.type = "button";
  close.className = "ui-side-panel-close";
  close.setAttribute("aria-label", opts.closeLabel ?? "Close");
  close.append(createIcon("close", 16));
  close.addEventListener("click", () => opts.onClose?.());
  actions.hidden = false;
  actions.append(close);
  header.append(h, actions);

  const body = div("ui-side-panel-body");
  setSlotContent(body, opts.body);
  body.hidden = false;
  panel.append(header, body);
  if (opts.footer) {
    const footer = div("ui-side-panel-footer");
    setSlotContent(footer, opts.footer);
    panel.append(footer);
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && opts.onClose) {
      e.stopPropagation();
      opts.onClose();
    }
  };
  panel.addEventListener("keydown", onKey);
  return {
    el: panel,
    body,
    destroy: () => {
      panel.removeEventListener("keydown", onKey);
      for (const u of unbinds) u();
      panel.remove();
    },
  };
}
