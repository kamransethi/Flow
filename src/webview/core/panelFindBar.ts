/**
 * Shared floating find bar for DOM document panels (PDF, Office): header
 * toggle, search input, match count, Previous/Next and close. Escape closes
 * and returns focus to the toggle; each panel owns its match state.
 */
import { createButton, createIcon, createIconButton } from "./uiDomButtons";
import { createInput } from "./uiDomFields";
import { formatShortcut } from "../utils/platform";

export interface PanelFindBarHandlers {
  onPrev: () => void;
  onNext: () => void;
  onInput: () => void;
  /** Called after opening; `wasHidden` is true when it was closed before. */
  onOpen?: (wasHidden: boolean) => void;
  onClose?: () => void;
  /** Optional gate (Office only opens once a viewer is loaded). */
  canOpen?: () => boolean;
}

export interface PanelFindBarConfig extends PanelFindBarHandlers {
  /** Class prefix: `<prefix>-find-popup`, `-input`, `-result`, `-btn`. */
  prefix: string;
  /** Accessible name of the popup, input and toggle ("Find in PDF"). */
  ariaLabel: string;
  /** Start with Previous/Next disabled until matches exist. */
  navDisabled?: boolean;
}

export interface PanelFindBarHandle {
  el: HTMLElement;
  toggle: HTMLButtonElement;
  input: HTMLInputElement;
  result: HTMLElement;
  prevButton: HTMLButtonElement;
  nextButton: HTMLButtonElement;
  closeButton: HTMLButtonElement;
  open(): void;
  close(): void;
  reset(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

export function createPanelFindBar(
  config: PanelFindBarConfig,
): PanelFindBarHandle {
  const prefix = config.prefix;
  const input = createInput({
    type: "search",
    size: "sm",
    className: `${prefix}-find-input`,
    placeholder: config.ariaLabel,
    ariaLabel: config.ariaLabel,
  });
  const result = el("span", `${prefix}-find-result`);
  const popup = el("div", `${prefix}-find-popup`);
  popup.hidden = true;
  popup.setAttribute("role", "search");
  popup.setAttribute("aria-label", config.ariaLabel);

  const toggle = createButton({
    label: "Find",
    iconStart: "search",
    variant: "ghost",
    size: "sm",
    pressed: false,
    title: `${config.ariaLabel} (${formatShortcut({ mod: true, key: "F" })})`,
    extraClass: `${prefix}-find-btn`,
  });
  toggle.setAttribute("aria-label", config.ariaLabel);
  toggle.addEventListener("click", () => {
    if (popup.hidden) open();
    else close();
  });

  const prevButton = createIconButton({
    icon: "arrow-up",
    label: "Previous match",
    size: "sm",
    disabled: config.navDisabled === true,
    onClick: config.onPrev,
  });
  const nextButton = createIconButton({
    icon: "arrow-down",
    label: "Next match",
    size: "sm",
    disabled: config.navDisabled === true,
    onClick: config.onNext,
  });
  const closeButton = createIconButton({
    icon: "close",
    label: "Close find",
    size: "sm",
    onClick: () => close(),
  });

  const setActive = (active: boolean): void => {
    toggle.setAttribute("aria-pressed", String(active));
    toggle.classList.toggle("is-active", active);
  };
  const open = (): void => {
    if (config.canOpen && !config.canOpen()) return;
    const wasHidden = popup.hidden;
    popup.hidden = false;
    setActive(true);
    config.onOpen?.(wasHidden);
    input.focus();
    input.select();
  };
  const close = (): void => {
    if (popup.hidden) return;
    const focusWasInside = popup.contains(document.activeElement);
    popup.hidden = true;
    setActive(false);
    config.onClose?.();
    if (focusWasInside) toggle.focus();
  };
  const reset = (): void => {
    popup.hidden = true;
    setActive(false);
    input.value = "";
    result.textContent = "";
    if (config.navDisabled === true) {
      prevButton.disabled = true;
      nextButton.disabled = true;
    }
  };

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (e.shiftKey) config.onPrev();
      else config.onNext();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  });
  input.addEventListener("input", config.onInput);
  popup.append(
    createIcon("search", 16),
    input,
    result,
    prevButton,
    nextButton,
    closeButton,
  );
  return {
    el: popup,
    toggle,
    input,
    result,
    prevButton,
    nextButton,
    closeButton,
    open,
    close,
    reset,
  };
}
