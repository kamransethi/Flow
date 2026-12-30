/**
 * Shared measured-overflow controller for PanelShell (ADR 0042 / spec 249).
 *
 * The React and DOM PanelShell twins both render declared item wrappers
 * (`[data-overflow-item]`) and call this controller. It measures natural widths
 * with an inert probe, observes the header row, plans with the pure tiered
 * planner and folds items into the single ⋯ menu.
 */
import {
  EMPTY_TIERED_PLAN,
  planTieredOverflow,
  sameTieredPlan,
  type OverflowTier,
  type TieredPlan,
  type TieredPlanItem,
  type TieredPlanMetrics,
} from "../shared/overflow/tieredModel";
import { onFlowThemeChange } from "../shared/flowTheme";
import { openMenu, type MenuEntry, type OpenMenuHandle } from "./uiDomOverlays";

export interface PanelOverflowDeclaration {
  id: string;
  /** Priority tier: commit never folds. */
  tier: OverflowTier;
  /** Menu label; defaults to the control's aria-label or text. */
  label?: string | (() => string);
  menuGroup?: string;
  icon?: string;
  shortcut?: string;
  /** Fold / compact atomically with items sharing this unit id. */
  unit?: string;
  rank?: number;
  labelRank?: number;
  /** Has an icon-only variant (drops its button label before folding). */
  dropLabel?: boolean;
  /** Essential floor compaction: hide in the compacted unit, or shrink. */
  compact?: "hide" | "min";
  /** Essential input-bearing items stay visible rather than folding away. */
  neverFold?: boolean;
  /** Omit the folded item from the ⋯ menu (decorative info like filename). */
  hideInMenu?: boolean;
  disabled?: boolean | (() => boolean);
  disabledReason?: string | (() => string | undefined);
  checked?: boolean | (() => boolean);
  onSelect?: (wrapper: HTMLElement) => void;
}

export interface PanelOverflowConfig {
  header: HTMLElement;
  trigger: HTMLButtonElement;
  triggerSlot: HTMLElement;
  /** Show the trigger/menu only for folded actions (no duplicate visible actions). */
  foldedOnlyMenu?: boolean;
  declarations:
    | readonly PanelOverflowDeclaration[]
    | (() => readonly PanelOverflowDeclaration[]);
  auxiliary: () => readonly MenuEntry[];
  overflowLabel?: string;
}

export interface PanelOverflowHandle {
  refresh: () => void;
  destroy: () => void;
}

const TITLE_ID = "__title";
const TRIGGER_ID = "__overflow";
export const FILE_NAME_ITEM_ID = "__file";
const FILE_ID = FILE_NAME_ITEM_ID;
const FILE_DECL: PanelOverflowDeclaration = {
  id: FILE_ID,
  tier: "decorative",
  rank: 0,
  label: "File name",
  menuGroup: "File",
  hideInMenu: true,
};

function resolve<T>(value: T | (() => T)): T {
  return typeof value === "function" ? (value as () => T)() : value;
}

function px(value: string | undefined): number {
  const n = parseFloat(value ?? "");
  return Number.isFinite(n) ? n : 0;
}

function wrapperFor(header: HTMLElement, id: string): HTMLElement | null {
  return header.querySelector<HTMLElement>(`[data-overflow-item="${id}"]`);
}

function controlOf(wrapper: HTMLElement): HTMLElement {
  return (
    wrapper.querySelector<HTMLElement>(
      "button, input, select, textarea, [role='button'], a[href]",
    ) ?? wrapper
  );
}

function isDisabled(
  wrapper: HTMLElement,
  decl: PanelOverflowDeclaration,
): boolean {
  if (decl.disabled !== undefined) return Boolean(resolve(decl.disabled));
  const control = controlOf(wrapper) as
    HTMLButtonElement | HTMLInputElement | HTMLSelectElement;
  return (
    Boolean(control.disabled) ||
    control.getAttribute("aria-disabled") === "true"
  );
}

function isChecked(
  wrapper: HTMLElement,
  decl: PanelOverflowDeclaration,
): boolean | undefined {
  if (decl.checked !== undefined) return Boolean(resolve(decl.checked));
  const control = controlOf(wrapper);
  const pressed = control.getAttribute("aria-pressed");
  if (pressed !== null) return pressed === "true";
  const checked = control.getAttribute("aria-checked");
  if (checked !== null) return checked === "true";
  if (control instanceof HTMLInputElement && control.type === "checkbox")
    return control.checked;
  return undefined;
}

/**
 * Measures natural widths from an inert probe and re-plans on container
 * resize. Returns a refresh function for label/content changes.
 */
export function attachPanelOverflow(
  config: PanelOverflowConfig,
): PanelOverflowHandle {
  const { header, trigger, triggerSlot } = config;
  const getDeclarations = (): readonly PanelOverflowDeclaration[] =>
    typeof config.declarations === "function"
      ? config.declarations()
      : config.declarations;
  const declById = new Map<string, PanelOverflowDeclaration>();
  const rebuildDeclarations = (): void => {
    declById.clear();
    for (const decl of getDeclarations()) declById.set(decl.id, decl);
  };
  rebuildDeclarations();

  interface Entry {
    id: string;
    decl: PanelOverflowDeclaration;
    wrapper: HTMLElement | null; // null for the title pseudo-item / trigger
    control: HTMLElement | null;
    full: number;
    icon?: number;
    compact?: number;
  }

  let entries: Entry[] = [];
  let metrics: TieredPlanMetrics = { itemGap: 0, groupGap: 0 };
  let available = 0;
  let previous: TieredPlan = EMPTY_TIERED_PLAN;
  let frame = 0;
  let measureFrame = 0;
  let measuredWithLayout = false;
  let menu: OpenMenuHandle | null = null;
  let destroyed = false;

  const orderedWrappers = (): HTMLElement[] => {
    const all = Array.from(
      header.querySelectorAll<HTMLElement>("[data-overflow-item]"),
    );
    const title = header.querySelector<HTMLElement>(".ui-panel-shell-title");
    return buildOrder(title, all);
  };

  function buildOrder(
    title: HTMLElement | null,
    all: HTMLElement[],
  ): HTMLElement[] {
    const out: HTMLElement[] = [];
    for (const child of Array.from(header.children)) {
      if (child === title) {
        const file = wrapperFor(header, FILE_ID);
        if (file) out.push(file);
        continue;
      }
      if (child instanceof HTMLElement) {
        for (const el of all) {
          if (child.contains(el) && !(title?.contains(el) ?? false)) {
            out.push(el);
          }
        }
      }
    }
    return out;
  }

  const probeEl = (): HTMLElement => {
    const probe = document.createElement("div");
    probe.className = "ui-panel-shell-header ui-overflow-probe";
    probe.setAttribute("aria-hidden", "true");
    probe.setAttribute("inert", "");
    probe.style.cssText =
      "position:absolute;left:-10000px;top:0;visibility:hidden;pointer-events:none;width:max-content;max-width:none;height:auto;min-height:0;overflow:visible;flex-wrap:nowrap;";
    header.parentElement?.appendChild(probe);
    return probe;
  };

  const measure = (): void => {
    if (destroyed) return;
    const probe = probeEl();
    const widths = new Map<
      string,
      { full: number; icon?: number; compact?: number }
    >();

    const wrappers = orderedWrappers();
    // Internal title pseudo item: measure the title's minimum width (mark +
    // tag + gaps) with the name collapsed and the filename hidden.
    const title = header.querySelector<HTMLElement>(".ui-panel-shell-title");
    let titleMin = 0;
    if (title) {
      const clone = title.cloneNode(true) as HTMLElement;
      clone
        .querySelectorAll<HTMLElement>("[data-overflow-item]")
        .forEach((n) => {
          n.hidden = true;
        });
      const name = clone.querySelector<HTMLElement>(".ui-panel-shell-name");
      if (name) {
        name.style.width = "0";
        name.style.minWidth = "0";
        name.style.flex = "none";
        name.style.overflow = "hidden";
        name.style.padding = "0";
        name.style.margin = "0";
      }
      const fileClone = clone.querySelector<HTMLElement>(
        ".ui-panel-shell-file",
      );
      if (fileClone) fileClone.hidden = true;
      probe.appendChild(clone);
      titleMin = clone.getBoundingClientRect().width;
      clone.remove();
    }

    for (const wrapper of wrappers) {
      const id = wrapper.dataset.overflowItem ?? "";
      if (!id) continue;
      const decl = declById.get(id) ?? (id === FILE_ID ? FILE_DECL : null);
      if (!decl) continue;
      const measureClone = (classes: string[]): number => {
        const clone = wrapper.cloneNode(true) as HTMLElement;
        clone.hidden = false;
        clone.classList.remove(
          "ui-overflow-icon-only",
          "ui-overflow-compacted",
        );
        for (const c of classes) clone.classList.add(c);
        probe.appendChild(clone);
        const width = clone.getBoundingClientRect().width;
        clone.remove();
        return width;
      };
      const full = measureClone([]);
      const entry: { full: number; icon?: number; compact?: number } = {
        full,
      };
      if (decl.dropLabel) entry.icon = measureClone(["ui-overflow-icon-only"]);
      if (decl.compact === "min")
        entry.compact = measureClone(["ui-overflow-compacted"]);
      widths.set(id, entry);
    }

    // Trigger width.
    const triggerClone = trigger.cloneNode(true) as HTMLElement;
    triggerClone.hidden = false;
    triggerClone.removeAttribute("style");
    probe.appendChild(triggerClone);
    const triggerWidth = triggerClone.getBoundingClientRect().width;
    triggerClone.remove();
    widths.set(TRIGGER_ID, { full: triggerWidth });

    // Gaps: header gap plus slot leading space; item gap inside each slot.
    const headerStyle = getComputedStyle(header);
    const headerGap = px(headerStyle.columnGap || headerStyle.gap);
    const itemGaps: Record<string, number> = {};
    const groupGaps: Record<string, number> = {};
    const slotFor = (el: HTMLElement): HTMLElement | null =>
      el.closest<HTMLElement>(".ui-panel-shell-header > [data-slot]");
    let maxItemGap = 0;
    let maxGroupGap = headerGap;
    for (const slot of Array.from(
      header.querySelectorAll<HTMLElement>(":scope > [data-slot]"),
    )) {
      const style = getComputedStyle(slot);
      const gap = px(style.columnGap || style.gap);
      maxItemGap = Math.max(maxItemGap, gap);
      const leading =
        px(style.paddingLeft) +
        px(style.borderLeftWidth) +
        px(style.marginLeft);
      const groupGap = headerGap + leading;
      maxGroupGap = Math.max(maxGroupGap, groupGap);
      itemGaps[slot.dataset.slot ?? ""] = gap;
      groupGaps[slot.dataset.slot ?? ""] = groupGap;
    }
    // Title pseudo and file wrapper share the title gap (8px).
    const titleStyle = title ? getComputedStyle(title) : null;
    const titleGap = titleStyle
      ? px(titleStyle.columnGap || titleStyle.gap)
      : 0;
    itemGaps.title = titleGap;
    groupGaps.title = headerGap;
    itemGaps.leading = itemGaps.leading ?? maxItemGap;
    metrics = {
      itemGap: maxItemGap,
      groupGap: maxGroupGap,
      itemGaps,
      groupGaps,
    };

    const built: Entry[] = [
      {
        id: TITLE_ID,
        decl: {
          id: TITLE_ID,
          tier: "commit",
          group: "title",
        } as PanelOverflowDeclaration,
        wrapper: null,
        control: title,
        full: titleMin,
      },
    ];
    for (const wrapper of wrappers) {
      const id = wrapper.dataset.overflowItem ?? "";
      const decl = declById.get(id) ?? (id === FILE_ID ? FILE_DECL : null);
      if (!decl) continue;
      const w = widths.get(id) ?? { full: 0 };
      const slot = slotFor(wrapper)?.dataset.slot ?? "primary";
      built.push({
        id,
        decl,
        wrapper,
        control: controlOf(wrapper),
        full: w.full,
        icon: w.icon,
        compact: w.compact,
      });
      void slot;
    }
    built.push({
      id: TRIGGER_ID,
      decl: {
        id: TRIGGER_ID,
        tier: "commit",
        group: "overflow",
      } as PanelOverflowDeclaration,
      wrapper: null,
      control: trigger,
      full: triggerWidth,
    });
    entries = built;
    probe.remove();
    measuredWithLayout = header.clientWidth > 0;
  };

  const planItems = (): TieredPlanItem[] => {
    const out: TieredPlanItem[] = [];
    for (const entry of entries) {
      const wrapper = entry.wrapper;
      const slot = wrapper
        ? (wrapper.closest<HTMLElement>(".ui-panel-shell-header > [data-slot]")
            ?.dataset.slot ?? "primary")
        : entry.id === TITLE_ID
          ? "title"
          : "overflow";
      const decl = entry.decl;
      if (entry.control?.hasAttribute("hidden")) continue;
      out.push({
        id: entry.id,
        group: slot,
        width: entry.full,
        iconWidth: entry.icon,
        compactWidth: entry.compact,
        compactHidden: decl.compact === "hide",
        tier: decl.tier,
        rank: decl.rank,
        labelRank: decl.labelRank,
        unit: decl.unit,
        neverFold: decl.neverFold,
      });
    }
    return out;
  };

  const focusPreservingApply = (plan: TieredPlan): void => {
    const active = document.activeElement as HTMLElement | null;
    const planItemsNow = planItems();
    const hiddenIds = new Set(plan.hidden);
    const compactHiddenIds = new Set<string>();
    for (const entry of entries) {
      if (
        entry.wrapper &&
        plan.compacted.has(entry.id) &&
        entry.decl.compact === "hide"
      ) {
        compactHiddenIds.add(entry.id);
      }
    }
    for (const entry of entries) {
      if (!entry.wrapper) continue;
      const hidden =
        hiddenIds.has(entry.id) ||
        compactHiddenIds.has(entry.id) ||
        Boolean(entry.control?.hasAttribute("hidden"));
      entry.wrapper.hidden = hidden;
      entry.wrapper.classList.toggle("ui-overflow-hidden", hidden);
      entry.wrapper.classList.toggle(
        "ui-overflow-icon-only",
        plan.iconOnly.has(entry.id),
      );
      entry.wrapper.classList.toggle(
        "ui-overflow-compacted",
        plan.compacted.has(entry.id),
      );
    }
    void planItemsNow;

    // Hide slots whose declared wrappers are all folded/shed (keep title and
    // overflow in charge of their own visibility) so empty slots add no gap,
    // padding or dangling separator to the real row.
    const slots = new Set<HTMLElement>();
    for (const entry of entries) {
      if (!entry.wrapper) continue;
      const slot = entry.wrapper.closest<HTMLElement>(
        ".ui-panel-shell-header > [data-slot]",
      );
      if (
        slot &&
        slot.dataset.slot !== "title" &&
        slot.dataset.slot !== "overflow"
      ) {
        slots.add(slot);
      }
    }
    for (const slot of slots) {
      const wrappers = Array.from(
        slot.querySelectorAll<HTMLElement>("[data-overflow-item]"),
      );
      if (wrappers.length === 0) continue;
      const hasVisibleWrapper = wrappers.some((wrapper) => !wrapper.hidden);
      const hasOtherContent = Array.from(slot.children).some(
        (child) =>
          !(child as HTMLElement).matches("[data-overflow-item]") &&
          !(child as HTMLElement).hidden,
      );
      const empty = !hasVisibleWrapper && !hasOtherContent;
      slot.hidden = empty;
      slot.classList.toggle("ui-overflow-slot-empty", empty);
    }

    // Focus preservation: focused item folded -> ⋯; ⋯ hidden -> first control.
    const triggerHidden = triggerSlot.hidden;
    if (active && active !== document.body) {
      const owner = active.closest<HTMLElement>("[data-overflow-item]");
      if (owner && owner.hidden) {
        if (!triggerHidden) trigger.focus();
      } else if (active === trigger && triggerHidden) {
        const first = header.querySelector<HTMLElement>(
          "[data-overflow-item]:not([hidden]) button:not(:disabled), [data-overflow-item]:not([hidden]) input:not(:disabled)",
        );
        first?.focus();
      }
    }
  };

  const syncTriggerSlot = (): void => {
    // Only menu-capable declarations count: commit actions, decorative info
    // hidden from the menu (filename/counts) and auxiliary actions decide.
    const hasFoldable =
      !config.foldedOnlyMenu &&
      getDeclarations().some((d) => d.tier !== "commit" && !d.hideInMenu);
    const hasAux = config.auxiliary().length > 0;
    const show = hasFoldable || hasAux;
    triggerSlot.hidden = !show;
    trigger.hidden = !show;
  };

  const syncFoldedTrigger = (plan: TieredPlan): void => {
    if (!config.foldedOnlyMenu) return;
    const anyFolded = entries.some((entry) => {
      if (!entry.wrapper || entry.control?.hasAttribute("hidden")) return false;
      const decl = declById.get(entry.id);
      if (!decl || decl.hideInMenu) return false;
      const compactHidden =
        plan.compacted.has(entry.id) && decl.compact === "hide";
      return plan.hidden.has(entry.id) || compactHidden;
    });
    const show = anyFolded || config.auxiliary().length > 0;
    triggerSlot.hidden = !show;
    trigger.hidden = !show;
  };

  const buildMenuEntries = (plan: TieredPlan): MenuEntry[] => {
    rebuildDeclarations();
    const out: MenuEntry[] = [];
    let currentGroup: string | null = null;
    const pushEntry = (entry: Entry, decl: PanelOverflowDeclaration) => {
      const wrapper = entry.wrapper;
      if (!wrapper || decl.hideInMenu) return;
      if (entry.control?.hasAttribute("hidden")) return;
      const group = decl.menuGroup ?? "Actions";
      if (group !== currentGroup) {
        if (out.length > 0) out.push({ type: "separator" });
        out.push({ type: "label", label: group });
        currentGroup = group;
      }
      const control = entry.control ?? controlOf(wrapper);
      const labelFn = decl.label;
      const label =
        labelFn !== undefined
          ? String(resolve(labelFn))
          : control.getAttribute("aria-label") ||
            control.getAttribute("title") ||
            control.textContent?.trim() ||
            decl.id;
      const disabled = isDisabled(wrapper, decl);
      const checked = isChecked(wrapper, decl);
      const reasonValue =
        decl.disabledReason !== undefined
          ? resolve(decl.disabledReason)
          : disabled
            ? control.getAttribute("title") || undefined
            : undefined;
      const onSelect = () => {
        const before = document.activeElement;
        if (decl.onSelect) decl.onSelect(wrapper);
        else if (control instanceof HTMLElement) control.click();
        // A folded control may open a popover/dialog that focuses its own
        // field; the menu's close restores focus to the trigger afterwards.
        const opened = document.activeElement as HTMLElement | null;
        if (
          opened &&
          opened !== before &&
          opened !== trigger &&
          !opened.closest(".ui-menu-floating")
        ) {
          queueMicrotask(() => {
            if (document.activeElement === trigger) opened.focus();
          });
        }
      };
      const entryBase = {
        id: decl.id,
        label,
        icon: decl.icon,
        shortcut: decl.shortcut,
        disabled,
        disabledReason: reasonValue,
        onSelect,
      };
      out.push(
        checked !== undefined
          ? {
              ...entryBase,
              type: "checkbox",
              checked,
              keepOpen: false,
            }
          : { ...entryBase, type: "item" },
      );
    };

    for (const entry of entries) {
      const decl = declById.get(entry.id) ?? entry.decl;
      const compactHidden =
        plan.compacted.has(entry.id) && decl.compact === "hide";
      if (!plan.hidden.has(entry.id) && !compactHidden) continue;
      pushEntry(entry, decl);
    }

    const aux = config.auxiliary();
    if (!config.foldedOnlyMenu && out.length === 0 && aux.length === 0) {
      // Nothing is folded yet but the bar has foldable actions: keep the one
      // trigger useful by listing those actions instead of opening an empty menu.
      for (const entry of entries) {
        const decl = declById.get(entry.id) ?? entry.decl;
        if (decl.tier === "commit" || decl.hideInMenu) continue;
        pushEntry(entry, decl);
      }
    }
    if (aux.length > 0) {
      if (out.length > 0) {
        out.push({ type: "separator" });
        out.push({ type: "label", label: "More" });
      }
      out.push(...aux);
    }
    return out;
  };

  const closeMenu = (): void => {
    if (menu) {
      const handle = menu;
      menu = null;
      handle.close();
    }
  };

  trigger.addEventListener("click", () => {
    if (menu) {
      closeMenu();
      return;
    }
    const entriesNow = buildMenuEntries(currentPlan);
    if (entriesNow.length === 0) return;
    menu = openMenu(trigger, entriesNow, {
      placement: "bottom-end",
      label: config.overflowLabel ?? "More actions",
      onClose: () => {
        menu = null;
      },
    });
  });

  let currentPlan: TieredPlan = EMPTY_TIERED_PLAN;

  const applyPlan = (plan: TieredPlan): void => {
    currentPlan = plan;
    focusPreservingApply(plan);
    syncFoldedTrigger(plan);
  };

  const planNow = (): void => {
    if (destroyed) return;
    syncTriggerSlot();
    if (entries.length === 0) {
      measure();
    }
    const next = planTieredOverflow(planItems(), available, previous, metrics);
    if (!sameTieredPlan(next, previous)) {
      previous = next;
    }
    applyPlan(next);
  };

  const measureAndPlan = (): void => {
    if (destroyed) return;
    rebuildDeclarations();
    measure();
    available = headerAvailable(header);
    planNow();
  };

  const headerAvailable = (el: HTMLElement): number => {
    const style = getComputedStyle(el);
    return Math.max(
      0,
      el.clientWidth - px(style.paddingLeft) - px(style.paddingRight),
    );
  };

  const scheduleMeasure = (): void => {
    if (destroyed || measureFrame) return;
    measureFrame = requestAnimationFrame(() => {
      measureFrame = 0;
      measureAndPlan();
    });
  };

  const schedulePlan = (): void => {
    if (destroyed || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      available = headerAvailable(header);
      planNow();
    });
  };

  const observer =
    typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(() => {
          if (!measuredWithLayout) scheduleMeasure();
          else schedulePlan();
        })
      : null;
  observer?.observe(header);

  const mutationObserver =
    typeof MutationObserver !== "undefined"
      ? new MutationObserver((records) => {
          for (const record of records) {
            if (record.type === "characterData") {
              scheduleMeasure();
              return;
            }
            for (const node of Array.from(record.addedNodes)) {
              if (node instanceof Element && node.closest(".ui-overflow-probe"))
                continue;
              scheduleMeasure();
              return;
            }
            for (const node of Array.from(record.removedNodes)) {
              if (
                node instanceof Element &&
                node.classList?.contains("ui-overflow-probe")
              )
                continue;
              scheduleMeasure();
              return;
            }
          }
        })
      : null;
  mutationObserver?.observe(header, {
    childList: true,
    characterData: true,
    subtree: true,
  });

  const onResize = () => scheduleMeasure();
  window.addEventListener("resize", onResize);
  let live = true;
  void document.fonts?.ready.then(() => {
    if (live) scheduleMeasure();
  });

  // Theme changes alter font metrics and control padding.
  const offTheme = onFlowThemeChange(() => scheduleMeasure());

  measureAndPlan();
  // Defer one plan after mount so real layout and web fonts settle.
  queueMicrotask(() => scheduleMeasure());

  return {
    refresh: () => {
      measureAndPlan();
    },
    destroy: () => {
      destroyed = true;
      live = false;
      observer?.disconnect();
      mutationObserver?.disconnect();
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(frame);
      cancelAnimationFrame(measureFrame);
      offTheme();
      closeMenu();
    },
  };
}
