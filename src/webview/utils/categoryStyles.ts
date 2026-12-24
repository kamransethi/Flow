/**
 * Category label color definitions and dropdown for the Properties panel + meta bar.
 *
 * Every colour is a token: the accent hues reuse the accent tokens and the
 * rest are the --cat-* tokens in shared/tokens/semantic.css.
 */
import { bindDismiss, showFloating } from "../core/uiDomOverlays";
import { activateExclusive, closeExclusiveFor } from "../core/exclusiveOverlay";

export interface CategoryStyle {
  bg: string;
  color: string;
}

export const CATEGORY_COLORS: Record<string, CategoryStyle> = {
  Red: { bg: "var(--accent-red-light)", color: "var(--color-danger)" },
  Orange: { bg: "var(--cat-orange-bg)", color: "var(--cat-orange-fg)" },
  Amber: { bg: "var(--cat-amber-bg)", color: "var(--cat-amber-fg)" },
  Yellow: { bg: "var(--accent-yellow-light)", color: "var(--color-warning)" },
  Lime: { bg: "var(--cat-lime-bg)", color: "var(--cat-lime-fg)" },
  Green: { bg: "var(--accent-green-light)", color: "var(--color-success)" },
  Teal: { bg: "var(--cat-teal-bg)", color: "var(--cat-teal-fg)" },
  Cyan: { bg: "var(--cat-cyan-bg)", color: "var(--cat-cyan-fg)" },
  Sky: { bg: "var(--cat-sky-bg)", color: "var(--cat-sky-fg)" },
  Blue: { bg: "var(--accent-blue-light)", color: "var(--color-accent)" },
  Indigo: { bg: "var(--cat-indigo-bg)", color: "var(--cat-indigo-fg)" },
  Purple: { bg: "var(--accent-purple-light)", color: "var(--accent-purple)" },
  Pink: { bg: "var(--cat-pink-bg)", color: "var(--cat-pink-fg)" },
  Rose: { bg: "var(--cat-rose-bg)", color: "var(--cat-rose-fg)" },
  Slate: { bg: "var(--cat-slate-bg)", color: "var(--cat-slate-fg)" },
  Gray: { bg: "var(--cat-gray-bg)", color: "var(--cat-gray-fg)" },
};

export const CATEGORY_NAMES = Object.keys(CATEGORY_COLORS);

export const DEFAULT_CATEGORY_STYLE: CategoryStyle = {
  bg: "var(--color-bg-button)",
  color: "var(--color-fg-subtle)",
};

export function getCategoryStyle(category: string): CategoryStyle {
  return CATEGORY_COLORS[category] ?? DEFAULT_CATEGORY_STYLE;
}

/**
 * Show a compact 2-column category colour picker anchored to the given element.
 * Calls onSelect(name) when the user picks a colour.
 * Returns a close function.
 */
export function showCategoryDropdown(
  anchor: HTMLElement,
  onSelect: (name: string) => void,
): () => void {
  if (closeExclusiveFor(anchor)) return () => {};

  const dropdown = document.createElement("div");
  dropdown.className = "cat-dropdown";
  dropdown.setAttribute("role", "menu");
  dropdown.setAttribute("aria-label", "Category");

  CATEGORY_NAMES.forEach((name) => {
    const opt = document.createElement("button");
    opt.type = "button";
    opt.className = "cat-option";
    opt.setAttribute("role", "menuitemradio");
    opt.setAttribute("aria-checked", "false");
    const style = getCategoryStyle(name);

    const dot = document.createElement("span");
    dot.className = "cat-option-dot";
    dot.style.background = style.color;

    const lbl = document.createElement("span");
    lbl.textContent = name;

    opt.appendChild(dot);
    opt.appendChild(lbl);

    opt.addEventListener("click", (e) => {
      e.stopPropagation();
      close();
      onSelect(name);
    });

    dropdown.appendChild(opt);
  });

  let closed = false;
  let disposeFloat = () => {};
  let disposeDismiss = () => {};
  let disposeExclusive = () => {};
  const close = () => {
    if (closed) return;
    closed = true;
    disposeExclusive();
    disposeDismiss();
    disposeFloat();
    dropdown.remove();
  };

  document.body.appendChild(dropdown);
  disposeFloat = showFloating(dropdown, anchor, { placement: "bottom-start" });
  disposeDismiss = bindDismiss(dropdown, { anchor, onClose: close });
  disposeExclusive = activateExclusive({ anchor, close, el: dropdown });
  return close;
}
