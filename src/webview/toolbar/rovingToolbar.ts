/**
 * Roving tabindex for the two toolbars (spec 139). A toolbar is one tab stop:
 * the remembered control has `tabindex="0"`, the others `-1`. Arrow keys, Home
 * and End move between controls, `↓` opens a menu control, `Esc` hands focus
 * back to the document. Native listeners on the bar element, so keys typed in
 * a menu that React portals out of the bar never reach it.
 */

import type { Editor } from "@tiptap/core";
import { selectionBarMode } from "./selectionBarModel";

const CONTROL_SELECTOR = "button";

/** The last control focused in each bar, restored on re-entry. */
const lastFocused = new WeakMap<HTMLElement, HTMLElement>();

/** Enabled, visible controls in DOM order (width probe copies are skipped). */
export function rovingItems(bar: HTMLElement): HTMLElement[] {
  return Array.from(
    bar.querySelectorAll<HTMLButtonElement>(CONTROL_SELECTOR),
  ).filter(
    (b) =>
      !b.disabled && !b.closest(".toolbar-probe") && !b.closest("[hidden]"),
  );
}

function stopFor(bar: HTMLElement, items: HTMLElement[]): HTMLElement | null {
  const remembered = lastFocused.get(bar);
  if (remembered && items.includes(remembered)) return remembered;
  return items[0] ?? null;
}

/** Makes exactly one control a tab stop. Writes only what changes. */
export function syncRovingStops(bar: HTMLElement): void {
  const items = rovingItems(bar);
  const stop = stopFor(bar, items);
  for (const b of bar.querySelectorAll<HTMLElement>(CONTROL_SELECTOR)) {
    const want = b === stop ? "0" : "-1";
    if (b.getAttribute("tabindex") !== want) b.setAttribute("tabindex", want);
  }
}

/** Focuses the remembered control, or the first one with `fromStart`. */
export function focusToolbar(bar: HTMLElement, fromStart = false): boolean {
  const items = rovingItems(bar);
  if (fromStart) lastFocused.delete(bar);
  const target = stopFor(bar, items);
  if (!target) return false;
  target.focus();
  // A hidden bar (selection bar off or not shown yet) cannot take focus.
  return target.ownerDocument.activeElement === target;
}

function nextIndex(key: string, cur: number, count: number): number | null {
  switch (key) {
    case "ArrowRight":
      return cur < 0 ? 0 : (cur + 1) % count;
    case "ArrowLeft":
      return cur < 0 ? count - 1 : (cur - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

export interface RovingOptions {
  /** `Esc` in the bar: put focus back in the document. */
  returnFocus: () => void;
}

/** Wires a toolbar element. Returns the cleanup function. */
export function attachRovingToolbar(
  bar: HTMLElement,
  { returnFocus }: RovingOptions,
): () => void {
  syncRovingStops(bar);

  const observer = new MutationObserver(() => syncRovingStops(bar));
  observer.observe(bar, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["disabled", "hidden"],
  });

  const onFocusIn = (e: FocusEvent) => {
    const target = e.target as HTMLElement | null;
    const control = target?.closest<HTMLElement>(CONTROL_SELECTOR);
    if (!control || !bar.contains(control)) return;
    lastFocused.set(bar, control);
    syncRovingStops(bar);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const items = rovingItems(bar);
    const current = items.indexOf(
      bar.ownerDocument.activeElement as HTMLElement,
    );

    const next = e.shiftKey ? null : nextIndex(e.key, current, items.length);
    if (next !== null && items.length) {
      items[next].focus();
      e.preventDefault();
      return;
    }

    const control = items[current];
    if (
      e.key === "ArrowDown" &&
      control?.getAttribute("aria-haspopup") === "menu"
    ) {
      e.preventDefault();
      if (control.getAttribute("aria-expanded") !== "true") control.click();
      return;
    }

    if (e.key === "Escape" && !e.defaultPrevented) {
      e.preventDefault();
      returnFocus();
    }
  };

  bar.addEventListener("focusin", onFocusIn);
  bar.addEventListener("keydown", onKeyDown);
  return () => {
    observer.disconnect();
    bar.removeEventListener("focusin", onFocusIn);
    bar.removeEventListener("keydown", onKeyDown);
  };
}

const MAIN_ROW = ".formatting-toolbar [role='toolbar']";
const SELECTION_BAR = ".floating-formatting-bar";

/**
 * Alt+F10: from the document go to the selection bar when there is a
 * selection, otherwise the main toolbar; from the selection bar go to the main
 * toolbar; from the main toolbar go back to the document.
 */
export function reachToolbars(
  editor: Editor,
  from: EventTarget | null,
  root: Document = document,
): boolean {
  const main = root.querySelector<HTMLElement>(MAIN_ROW);
  const bar = root.querySelector<HTMLElement>(SELECTION_BAR);
  const node = from instanceof Node ? from : null;

  if (main && node && main.contains(node)) {
    editor.commands.focus(null, { scrollIntoView: false });
    return true;
  }
  const inBar = Boolean(bar && node && bar.contains(node));
  if (
    bar &&
    !inBar &&
    selectionBarMode(editor) !== null &&
    focusToolbar(bar, true)
  ) {
    return true;
  }
  if (main && focusToolbar(main)) return true;
  return false;
}
