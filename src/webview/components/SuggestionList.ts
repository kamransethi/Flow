/**
 * Author: Flux Software
 *
 * Shared UI component for TipTap suggestions.
 * Handles rendering, positioning, and keyboard navigation. Rows use the same
 * design as the block menu (`core/uiDomBlockMenu.ts`); the `slash-command-*`
 * classes are kept as hooks for tests and harnesses.
 */

import {
  createBlockMenuGroupLabel,
  createBlockMenuRow,
} from "../core/uiDomBlockMenu";
import { createEmptyState } from "../core/uiDomFields";
import { applyThemeScope } from "../shared/flowTheme";

export interface SuggestionItem {
  title: string;
  description: string;
  /** Codicon name. Anything else (empty, markup) renders no icon. */
  icon: string;
  /** Optional pill badge shown right of title (e.g. '.md', 'H2'). */
  badge?: string;
  /** Right-aligned, dimmed and clipped from the left. */
  path?: string;
  /** When true, renders a non-selectable loading indicator row. */
  loading?: boolean;
  /** When true, renders as a non-selectable category section label. */
  isGroupHeader?: boolean;
  /** Keyboard shortcut hint shown right-aligned (e.g. '⌘⌥1'). */
  shortcut?: string;
  [key: string]: unknown;
}

const ICON_NAME = /^[a-z][a-z0-9-]*$/;

export class SuggestionList {
  private popupEl: HTMLElement | null = null;
  private selectedIndex = 0;
  private items: SuggestionItem[] = [];
  private onSelect: (item: any) => void;

  constructor(onSelect: (item: any) => void) {
    this.onSelect = onSelect;
  }

  public mount(props: any) {
    this.popupEl = document.createElement("div");
    this.popupEl.className =
      "slash-command-menu ui-block-menu ui-block-menu-inline";
    this.popupEl.setAttribute("role", "listbox");
    // Keep the editor selection while clicking inside the menu.
    this.popupEl.addEventListener("mousedown", (e) => e.preventDefault());
    document.body.appendChild(this.popupEl);
    applyThemeScope(this.popupEl, props?.editor?.view?.dom ?? null);

    this.items = props.items;
    this.selectedIndex = this.findFirstSelectableIndex(0);
    this.render();
    this.position(props.clientRect?.());
  }

  public update(props: any) {
    const prev = this.selectedIndex;
    this.items = props.items;
    if (this.items.length === 0) {
      this.selectedIndex = 0;
    } else {
      // Clamp then skip past any header/loading items
      let idx = Math.min(prev, this.items.length - 1);
      idx = this.findFirstSelectableIndex(idx);
      this.selectedIndex = idx;
    }
    this.render();
    this.position(props.clientRect?.());
  }

  public handleKeyDown(event: KeyboardEvent): boolean {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      this.moveSelection(event.key === "ArrowDown" ? 1 : -1);
      return true;
    }
    if (event.key === "Enter" || event.key === "Tab") {
      const item = this.items[this.selectedIndex];
      if (item && !item.isGroupHeader && !item.loading) {
        this.onSelect(item);
        return true;
      }
    }
    if (event.key === "Escape") {
      this.destroy();
      return true;
    }
    return false;
  }

  /** Step the selection by `step`, wrapping and skipping headers/loading rows. */
  private moveSelection(step: 1 | -1) {
    const count = this.items.length;
    for (let n = 1; n <= count; n++) {
      const next = (((this.selectedIndex + step * n) % count) + count) % count;
      if (!this.isNonSelectable(next)) {
        this.selectedIndex = next;
        this.updateSelection();
        return;
      }
    }
  }

  public destroy() {
    this.popupEl?.remove();
    this.popupEl = null;
  }

  private render() {
    const popup = this.popupEl;
    if (!popup) return;
    popup.replaceChildren();

    if (this.items.length === 0) {
      const empty = createEmptyState({ icon: "search", title: "No results" });
      empty.classList.add("slash-command-empty");
      popup.appendChild(empty);
      return;
    }

    this.items.forEach((item, i) => {
      if (item.isGroupHeader) {
        const header = createBlockMenuGroupLabel(item.title);
        header.classList.add("slash-command-group-header");
        popup.appendChild(header);
        return;
      }

      if (item.loading) {
        const row = document.createElement("div");
        row.className = "ui-block-menu-empty-hint slash-command-loading";
        row.textContent = item.title;
        popup.appendChild(row);
        return;
      }

      const btn = createBlockMenuRow({
        label: item.title,
        icon: ICON_NAME.test(item.icon ?? "") ? item.icon : undefined,
        // A row with a path shows that instead; the description repeats the slug.
        description: item.path ? undefined : item.description || undefined,
        badge: item.badge,
        path: item.path,
        shortcut: item.shortcut,
      });
      btn.classList.add("slash-command-item");
      btn.dataset.itemIndex = String(i);
      if (i === this.selectedIndex) btn.classList.add("is-selected");

      btn.addEventListener("click", () => this.onSelect(item));
      btn.addEventListener("mouseenter", () => {
        this.selectedIndex = i;
        this.updateSelection(false);
      });

      popup.appendChild(btn);
    });
  }

  private updateSelection(scroll = true) {
    const allBtns =
      this.popupEl?.querySelectorAll<HTMLElement>("[data-item-index]");
    if (!allBtns) return;
    allBtns.forEach((el) => {
      const idx = parseInt(el.dataset.itemIndex ?? "-1", 10);
      const selected = idx === this.selectedIndex;
      el.classList.toggle("is-selected", selected);
      if (selected && scroll) el.scrollIntoView({ block: "nearest" });
    });
  }

  /** Returns true if the item at index is not keyboard-selectable. */
  private isNonSelectable(idx: number): boolean {
    const item = this.items[idx];
    return !item || !!item.isGroupHeader || !!item.loading;
  }

  /** Finds the first selectable index at or after `start`. Falls back to 0. */
  private findFirstSelectableIndex(start: number): number {
    for (let i = start; i < this.items.length; i++) {
      if (!this.isNonSelectable(i)) return i;
    }
    // Wrap: try from 0 if start was non-zero
    for (let i = 0; i < start && i < this.items.length; i++) {
      if (!this.isNonSelectable(i)) return i;
    }
    return 0;
  }

  private position(coords: any) {
    if (!coords || !this.popupEl) return;

    const { left, bottom, top } = coords;
    const popupHeight = this.popupEl.clientHeight || 350;
    const viewportHeight = window.innerHeight;

    if (bottom + popupHeight > viewportHeight && top - popupHeight > 0) {
      this.popupEl.style.top = `${top - popupHeight}px`;
    } else {
      this.popupEl.style.top = `${bottom + 4}px`;
    }
    this.popupEl.style.left = `${left}px`;
  }
}
