/**
 * Multi-set icon picker (spec 121 C4, FR-001..FR-010, ADR 0007).
 *
 * A floating, non-modal popover anchored to a button. One search box over
 * every enabled set, tabs per set family, a category menu, a Phosphor
 * weight switch, recents, a virtualized grid (only visible rows exist in
 * the DOM; one delegated handler), full keyboard support and an optional
 * "Remove icon" action.
 *
 * Usage:
 *   showIconPicker(button, { sets: ["codicon", "ph"], current, onSelect });
 *
 * Sets always appear in display order (Phosphor, Font Awesome, Codicons),
 * whatever order the caller passes. Each caller `context` remembers its last
 * tab + Phosphor weight, saved when an icon is picked (FR-011); category and
 * search always reset on open.
 *
 * Pure logic lives in iconPickerModel.ts; icon data/rendering in
 * core/iconSets.ts; recents + remembered views in core/iconPickerState.ts.
 */

import { createButton, createSpinner } from "../core/uiDomButtons";
import { activateExclusive } from "../core/exclusiveOverlay";
import { applyThemeScope } from "../shared/flowTheme";
import "./iconPicker.css";
import {
  ICON_SET_LABELS,
  PHOSPHOR_WEIGHTS,
  type IconPickerContext,
  type IconSetId,
  type PhosphorWeight,
  type SvgIconSetId,
} from "../../shared/iconRef";
import {
  loadIconIndex,
  loadIconSet,
  renderIcon,
  type IconIndex,
} from "../core/iconSets";
import {
  ensureIconPickerStateRequested,
  getIconPickerView,
  getIconRecents,
  recordIconPick,
  subscribeIconPickerState,
} from "../core/iconPickerState";
import { debounce, rafThrottle } from "./debounce";
import {
  buildSections,
  buildTabs,
  categoriesForTab,
  isGridKey,
  layoutRows,
  moveIndex,
  resolveInitialView,
  rowOfIndex,
  visibleRange,
  type IconRow,
  type IconTab,
  type InitialView,
  type PickerIcon,
} from "./iconPickerModel";

export interface IconPickerOptions {
  /** Sets offered (any order; shown in display order). Default `["codicon"]`. */
  sets?: readonly IconSetId[];
  /** Caller whose last view (tab + Phosphor weight) is remembered. Default `"default"`. */
  context?: IconPickerContext;
  /** Icon id highlighted and scrolled into view. */
  current?: string | null;
  /** Shows a "Remove icon" button (calls `onRemove`). */
  allowRemove?: boolean;
  onSelect: (id: string) => void;
  onRemove?: () => void;
}

const COLUMNS = 9;
/** Fixed height of every grid row (header, icons, status), px. */
const ROW_HEIGHT = 36;
/** Used when layout reports no height (hidden / jsdom). Matches iconPicker.css. */
const DEFAULT_VIEWPORT_HEIGHT = ROW_HEIGHT * 8;
const OVERSCAN_ROWS = 4;
const SEARCH_DEBOUNCE_MS = 80;
const ANCHOR_GAP = 4;
const VIEWPORT_MARGIN = 8;
const GRID_ID = "icon-picker-grid";
const WEIGHT_LABELS: Record<PhosphorWeight, string> = {
  regular: "Regular",
  thin: "Thin",
  light: "Light",
  bold: "Bold",
  fill: "Fill",
  duotone: "Duotone",
};

type SetState = "loading" | "ok" | "error";

interface PickerInstance {
  anchor: HTMLElement;
  close(returnFocus: boolean): void;
}

let active: PickerInstance | null = null;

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

function cellId(index: number): string {
  return `icon-picker-cell-${index}`;
}

function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, " ") : s;
}

/** Closes the open picker, if any (focus stays where it is). */
export function closeIconPicker(): void {
  active?.close(false);
}

/**
 * Opens the picker at `anchor`. Calling it again with the same anchor
 * toggles it closed; with a different anchor the picker moves there.
 */
export function showIconPicker(
  anchor: HTMLElement,
  options: IconPickerOptions,
): void {
  if (active) {
    const sameAnchor = active.anchor === anchor;
    active.close(false);
    if (sameAnchor) return;
  }
  createPicker(anchor, options);
}

function createPicker(anchor: HTMLElement, options: IconPickerOptions): void {
  const instance: PickerInstance = { anchor, close };
  const sets: readonly IconSetId[] =
    options.sets && options.sets.length ? options.sets : ["codicon"];
  const current = options.current ?? null;
  const context: IconPickerContext = options.context ?? "default";

  // ── State ────────────────────────────────────────────────────────────────
  const tabs = buildTabs(sets);
  const showTabs = tabs.length > 2;
  const initial = resolveInitialView(tabs, current, getIconPickerView(context));
  let tab: IconTab = tabs.find((t) => t.id === initial.tab) ?? tabs[0];
  let query = "";
  let category = "";
  let weight: PhosphorWeight = initial.weight;
  /** Set once the user switches tab or weight; a late host reply then no
   *  longer re-applies the remembered view. */
  let viewTouched = false;
  let index: IconIndex | null = null;
  let indexState: SetState = "loading";
  const setStates = new Map<SvgIconSetId, SetState>();
  let rows: IconRow[] = [];
  let icons: PickerIcon[] = [];
  let activeIndex = -1;
  let hoverIndex = -1;
  const renderedRows = new Map<number, HTMLElement>();
  let closed = false;
  let disposeExclusive = () => {};

  // ── DOM ──────────────────────────────────────────────────────────────────
  const container = el("div", "icon-picker");
  container.setAttribute("role", "dialog");
  container.setAttribute("aria-label", "Choose an icon");

  const searchInput = el("input", "input icon-picker-search");
  searchInput.type = "search";
  searchInput.placeholder =
    sets.length > 1 ? "Search all icons…" : "Search icons…";
  searchInput.setAttribute("aria-label", "Search icons");
  searchInput.setAttribute("aria-controls", GRID_ID);
  searchInput.autocomplete = "off";
  searchInput.spellcheck = false;
  container.appendChild(searchInput);

  const tabStrip = el("div", "icon-picker-tabs");
  tabStrip.setAttribute("role", "tablist");
  tabStrip.setAttribute("aria-label", "Icon sets");
  if (showTabs) container.appendChild(tabStrip);

  const toolbar = el("div", "icon-picker-toolbar");
  container.appendChild(toolbar);

  const grid = el("div", "icon-picker-grid");
  grid.id = GRID_ID;
  grid.tabIndex = 0;
  grid.setAttribute("role", "grid");
  grid.setAttribute("aria-label", "Icons");
  const spacer = el("div", "icon-picker-spacer");
  grid.appendChild(spacer);
  container.appendChild(grid);

  const footer = el("div", "icon-picker-footer");
  const footerId = el("span", "icon-picker-footer-id");
  const footerSet = el("span", "icon-picker-footer-set");
  footer.append(footerId, footerSet);
  if (options.allowRemove) {
    const remove = createButton({
      label: "Remove icon",
      variant: "danger",
      iconStart: "trash",
      size: "sm",
      extraClass: "icon-picker-remove",
      onClick: () => {
        close(true);
        options.onRemove?.();
      },
    });
    footer.appendChild(remove);
  }
  container.appendChild(footer);

  // ── Rendering ────────────────────────────────────────────────────────────
  function viewportHeight(): number {
    return grid.clientHeight || DEFAULT_VIEWPORT_HEIGHT;
  }

  function setStateOf(set: IconSetId): "ok" | "error" {
    return set !== "codicon" && setStates.get(set) === "error" ? "error" : "ok";
  }

  function renderTabs(): void {
    if (!tabStrip.childElementCount) {
      for (const t of tabs) {
        const btn = el("button", "icon-picker-tab", t.label);
        btn.type = "button";
        btn.setAttribute("role", "tab");
        btn.setAttribute("aria-controls", GRID_ID);
        btn.dataset.tab = t.id;
        tabStrip.appendChild(btn);
      }
    }
    for (const btn of tabStrip.querySelectorAll<HTMLButtonElement>(
      ".icon-picker-tab",
    )) {
      const selected = btn.dataset.tab === tab.id;
      btn.setAttribute("aria-selected", String(selected));
      btn.tabIndex = selected ? 0 : -1;
      btn.classList.toggle("icon-picker-tab-active", selected);
    }
  }

  function renderToolbar(): void {
    toolbar.replaceChildren();
    const categories = index ? categoriesForTab(index, tab) : [];
    if (categories.length) {
      const select = el("select", "select icon-picker-category");
      select.setAttribute("aria-label", "Category");
      select.appendChild(new Option("All categories", ""));
      for (const c of categories)
        select.appendChild(new Option(capitalize(c), c));
      select.value = category;
      toolbar.appendChild(select);
    }
    if (tab.sets.includes("ph")) {
      const group = el("div", "icon-picker-weights");
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", "Phosphor weight");
      for (const w of PHOSPHOR_WEIGHTS) {
        const btn = el("button", "icon-picker-weight", WEIGHT_LABELS[w]);
        btn.type = "button";
        btn.dataset.weight = w;
        btn.setAttribute("aria-pressed", String(w === weight));
        group.appendChild(btn);
      }
      toolbar.appendChild(group);
    }
    toolbar.hidden = toolbar.childElementCount === 0;
  }

  function statusRow(content: (HTMLElement | string)[]): HTMLElement {
    const status = el("div", "icon-picker-status");
    status.setAttribute("role", "status");
    status.append(...content);
    return status;
  }

  function retryButton(onRetry: () => void): HTMLButtonElement {
    return createButton({
      label: "Retry",
      variant: "secondary",
      size: "sm",
      extraClass: "icon-picker-retry",
      onClick: onRetry,
    });
  }

  function renderCell(icon: PickerIcon, flatIndex: number): HTMLElement {
    const cell = el("button", "icon-picker-cell");
    cell.type = "button";
    cell.tabIndex = -1;
    cell.id = cellId(flatIndex);
    cell.dataset.index = String(flatIndex);
    cell.setAttribute("role", "gridcell");
    cell.setAttribute("aria-label", `${icon.id}, ${ICON_SET_LABELS[icon.set]}`);
    const isCurrent = icon.id === current;
    cell.setAttribute("aria-selected", String(isCurrent));
    if (isCurrent) cell.classList.add("icon-picker-cell-current");
    if (flatIndex === activeIndex)
      cell.classList.add("icon-picker-cell-active");
    const glyph = renderIcon(icon.id, "icon-picker-glyph");
    glyph.setAttribute("aria-hidden", "true");
    cell.appendChild(glyph);
    return cell;
  }

  function renderRow(row: IconRow, rowIndex: number): HTMLElement {
    const node = el("div", "icon-picker-row");
    node.style.height = `${ROW_HEIGHT}px`;
    node.style.transform = `translateY(${rowIndex * ROW_HEIGHT}px)`;
    switch (row.kind) {
      case "header": {
        node.classList.add("icon-picker-row-header");
        node.setAttribute("aria-hidden", "true");
        node.appendChild(el("div", "icon-picker-header", row.label));
        break;
      }
      case "icons": {
        node.setAttribute("role", "row");
        row.icons.forEach((icon, i) =>
          node.appendChild(renderCell(icon, row.start + i)),
        );
        break;
      }
      case "status": {
        const set = row.set;
        node.appendChild(
          statusRow([
            `Couldn't load ${ICON_SET_LABELS[set]} icons.`,
            retryButton(() => {
              if (set !== "codicon") loadSet(set);
            }),
          ]),
        );
        break;
      }
      case "empty": {
        node.appendChild(statusRow(["No icons found"]));
        break;
      }
    }
    return node;
  }

  function renderWindow(): void {
    if (!index) return;
    const { start, end } = visibleRange(
      grid.scrollTop,
      viewportHeight(),
      ROW_HEIGHT,
      rows.length,
      OVERSCAN_ROWS,
    );
    for (const [i, node] of renderedRows) {
      if (i < start || i >= end) {
        node.remove();
        renderedRows.delete(i);
      }
    }
    for (let i = start; i < end; i++) {
      if (renderedRows.has(i)) continue;
      const node = renderRow(rows[i], i);
      renderedRows.set(i, node);
      spacer.appendChild(node);
    }
  }

  function renderLoadState(): void {
    spacer.replaceChildren();
    renderedRows.clear();
    spacer.style.height = "";
    if (indexState === "loading") {
      spacer.appendChild(
        statusRow([
          createSpinner({ size: "sm" }),
          el("span", "", "Loading icons…"),
        ]),
      );
    } else {
      spacer.appendChild(
        statusRow(["Couldn't load the icon list.", retryButton(loadIndex)]),
      );
    }
  }

  function updateFooter(): void {
    const icon = icons[hoverIndex] ?? icons[activeIndex];
    footerId.textContent = icon ? icon.id : "";
    footerSet.textContent = icon ? ICON_SET_LABELS[icon.set] : "";
  }

  function setActive(next: number, scroll: boolean): void {
    const prev = activeIndex;
    activeIndex = next;
    document
      .getElementById(cellId(prev))
      ?.classList.remove("icon-picker-cell-active");
    if (next >= 0) {
      if (scroll) scrollToIndex(next);
      document
        .getElementById(cellId(next))
        ?.classList.add("icon-picker-cell-active");
      grid.setAttribute("aria-activedescendant", cellId(next));
    } else {
      grid.removeAttribute("aria-activedescendant");
    }
    updateFooter();
  }

  function scrollToIndex(i: number): void {
    const rowIndex = rowOfIndex(rows, i);
    if (rowIndex < 0) return;
    const top = rowIndex * ROW_HEIGHT;
    const height = viewportHeight();
    if (top < grid.scrollTop) {
      // Reveal the section header too when the row directly follows it.
      const prev = rows[rowIndex - 1];
      grid.scrollTop = prev?.kind === "header" ? top - ROW_HEIGHT : top;
    } else if (top + ROW_HEIGHT > grid.scrollTop + height) {
      grid.scrollTop = top + ROW_HEIGHT - height;
    }
    renderWindow();
  }

  /** Recomputes rows. `keepId` re-finds an icon by id (last occurrence, so
   *  the set section wins over the Recent row). */
  function refresh(keepId: string | null): void {
    if (!index) {
      renderLoadState();
      return;
    }
    const sections = buildSections({
      index,
      sets: tab.sets,
      query,
      category,
      weight,
      recents: getIconRecents(),
    });
    ({ rows, icons } = layoutRows(sections, COLUMNS, setStateOf));
    spacer.replaceChildren();
    renderedRows.clear();
    spacer.style.height = `${rows.length * ROW_HEIGHT}px`;
    hoverIndex = -1;
    let next = -1;
    if (keepId) {
      for (let i = icons.length - 1; i >= 0; i--) {
        if (icons[i].id === keepId) {
          next = i;
          break;
        }
      }
    }
    activeIndex = next;
    renderWindow();
    setActive(next, next >= 0);
  }

  function resetView(): void {
    grid.scrollTop = 0;
    refresh(null);
  }

  // ── Data loading ─────────────────────────────────────────────────────────
  function loadSet(set: SvgIconSetId): void {
    setStates.set(set, "loading");
    loadIconSet(set).then(
      () => {
        setStates.set(set, "ok");
        if (!closed) refresh(icons[activeIndex]?.id ?? null);
      },
      () => {
        setStates.set(set, "error");
        if (!closed) refresh(icons[activeIndex]?.id ?? null);
      },
    );
    if (!closed && index) refresh(icons[activeIndex]?.id ?? null);
  }

  function loadIndex(): void {
    indexState = "loading";
    renderLoadState();
    loadIconIndex().then(
      (loaded) => {
        if (closed) return;
        index = loaded;
        indexState = "ok";
        renderToolbar();
        refresh(current);
        position();
      },
      () => {
        if (closed) return;
        indexState = "error";
        renderLoadState();
      },
    );
  }

  // ── Actions ──────────────────────────────────────────────────────────────
  function pick(i: number): void {
    const icon = icons[i];
    if (!icon) return;
    close(true);
    recordIconPick(icon.id, context, showTabs ? { tab: tab.id, weight } : null);
    options.onSelect(icon.id);
  }

  function close(returnFocus: boolean): void {
    if (closed) return;
    closed = true;
    disposeExclusive();
    runSearch.cancel();
    onScroll.cancel();
    unsubscribeState();
    document.removeEventListener("mousedown", onOutsidePointer, true);
    window.removeEventListener("resize", reposition);
    window.removeEventListener("scroll", onWindowScroll, true);
    container.remove();
    if (active === instance) active = null;
    if (returnFocus && anchor.isConnected) anchor.focus();
  }

  // ── Positioning (FR-008) ─────────────────────────────────────────────────
  function position(): void {
    if (closed) return;
    if (!anchor.isConnected) {
      close(false);
      return;
    }
    const rect = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const spaceBelow = vh - rect.bottom - ANCHOR_GAP - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - ANCHOR_GAP - VIEWPORT_MARGIN;
    container.style.maxHeight = `${Math.max(spaceBelow, spaceAbove, 0)}px`;
    const height = container.offsetHeight;
    const width = container.offsetWidth;
    const below = height <= spaceBelow || spaceBelow >= spaceAbove;
    const top = below
      ? rect.bottom + ANCHOR_GAP
      : Math.max(VIEWPORT_MARGIN, rect.top - ANCHOR_GAP - height);
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(rect.left, vw - width - VIEWPORT_MARGIN),
    );
    container.style.top = `${top}px`;
    container.style.left = `${left}px`;
  }
  const reposition = rafThrottle(position);

  function onWindowScroll(e: Event): void {
    if (e.target instanceof Node && container.contains(e.target)) return;
    reposition();
  }

  function onOutsidePointer(e: MouseEvent): void {
    const target = e.target;
    if (!(target instanceof Node)) return;
    if (container.contains(target) || anchor.contains(target)) return;
    close(false);
  }

  // ── Events ───────────────────────────────────────────────────────────────
  const runSearch = debounce(() => {
    query = searchInput.value;
    resetView();
  }, SEARCH_DEBOUNCE_MS);
  searchInput.addEventListener("input", () => runSearch());

  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" && icons.length) {
      e.preventDefault();
      e.stopPropagation();
      grid.focus();
      setActive(activeIndex >= 0 ? activeIndex : 0, true);
    } else if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      if (searchInput.value !== query) {
        runSearch.cancel();
        query = searchInput.value;
        refresh(null);
      }
      pick(activeIndex >= 0 ? activeIndex : 0);
    }
  });

  grid.addEventListener("keydown", (e) => {
    if (isGridKey(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      if (
        e.key === "ArrowUp" &&
        activeIndex >= 0 &&
        rows.findIndex((r) => r.kind === "icons") ===
          rowOfIndex(rows, activeIndex)
      ) {
        searchInput.focus();
        return;
      }
      const pageRows = Math.max(
        1,
        Math.floor(viewportHeight() / ROW_HEIGHT) - 1,
      );
      setActive(
        moveIndex(rows, icons.length, activeIndex, e.key, pageRows),
        true,
      );
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      pick(activeIndex);
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // Type-to-search: keystrokes in the grid go to the search box.
      e.preventDefault();
      searchInput.focus();
      searchInput.value += e.key;
      runSearch();
    } else if (e.key === "Backspace") {
      e.preventDefault();
      searchInput.focus();
    }
  });

  grid.addEventListener("focus", () => {
    if (activeIndex < 0 && icons.length) setActive(0, true);
  });

  grid.addEventListener("mousedown", (e) => {
    // Keep focus where it is; the click handler picks.
    if (e.target instanceof Element && e.target.closest(".icon-picker-cell")) {
      e.preventDefault();
    }
  });

  grid.addEventListener("click", (e) => {
    const cell =
      e.target instanceof Element
        ? e.target.closest<HTMLElement>(".icon-picker-cell")
        : null;
    if (cell?.dataset.index) pick(Number(cell.dataset.index));
  });

  grid.addEventListener("mouseover", (e) => {
    const cell =
      e.target instanceof Element
        ? e.target.closest<HTMLElement>(".icon-picker-cell")
        : null;
    const next = cell?.dataset.index ? Number(cell.dataset.index) : -1;
    if (next !== hoverIndex) {
      hoverIndex = next;
      updateFooter();
    }
  });

  grid.addEventListener("mouseleave", () => {
    hoverIndex = -1;
    updateFooter();
  });

  const onScroll = rafThrottle(renderWindow);
  grid.addEventListener("scroll", () => onScroll(), { passive: true });

  tabStrip.addEventListener("click", (e) => {
    const btn =
      e.target instanceof Element
        ? e.target.closest<HTMLElement>(".icon-picker-tab")
        : null;
    const next = tabs.find((t) => t.id === btn?.dataset.tab);
    if (!next || next.id === tab.id) return;
    viewTouched = true;
    tab = next;
    category = "";
    renderTabs();
    renderToolbar();
    resetView();
  });

  tabStrip.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    e.stopPropagation();
    const at = tabs.findIndex((t) => t.id === tab.id);
    const next =
      tabs[(at + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
    viewTouched = true;
    tab = next;
    category = "";
    renderTabs();
    renderToolbar();
    resetView();
    tabStrip.querySelector<HTMLElement>(`[data-tab="${next.id}"]`)?.focus();
  });

  toolbar.addEventListener("change", (e) => {
    if (e.target instanceof HTMLSelectElement) {
      category = e.target.value;
      resetView();
    }
  });

  toolbar.addEventListener("click", (e) => {
    const btn =
      e.target instanceof Element
        ? e.target.closest<HTMLElement>(".icon-picker-weight")
        : null;
    const w = PHOSPHOR_WEIGHTS.find((x) => x === btn?.dataset.weight);
    if (!w || w === weight) return;
    viewTouched = true;
    weight = w;
    renderToolbar();
    resetView();
  });

  container.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    }
  });

  container.addEventListener("focusout", (e) => {
    const next = e.relatedTarget;
    if (
      next instanceof Node &&
      !container.contains(next) &&
      !anchor.contains(next)
    ) {
      close(false);
    }
  });

  /** Switches to `view` (from a late host reply) if it differs. */
  function applyView(view: InitialView): boolean {
    const next = tabs.find((t) => t.id === view.tab) ?? tabs[0];
    if (next.id === tab.id && view.weight === weight) return false;
    tab = next;
    weight = view.weight;
    category = "";
    if (showTabs) renderTabs();
    renderToolbar();
    grid.scrollTop = 0;
    return true;
  }

  const unsubscribeState = subscribeIconPickerState(() => {
    if (closed) return;
    const viewChanged =
      !viewTouched &&
      applyView(resolveInitialView(tabs, current, getIconPickerView(context)));
    if (index && (viewChanged || !query.trim())) {
      refresh(viewChanged ? current : (icons[activeIndex]?.id ?? null));
    }
  });

  // ── Mount ────────────────────────────────────────────────────────────────
  active = instance;
  if (showTabs) renderTabs();
  renderToolbar();
  document.body.appendChild(container);
  applyThemeScope(container, anchor);
  disposeExclusive = activateExclusive({
    anchor,
    close: () => close(false),
    el: container,
  });
  document.addEventListener("mousedown", onOutsidePointer, true);
  window.addEventListener("resize", reposition);
  window.addEventListener("scroll", onWindowScroll, true);
  ensureIconPickerStateRequested();
  loadIndex();
  for (const set of sets) {
    if (set !== "codicon") loadSet(set);
  }
  position();
  if (!closed) searchInput.focus();
}
