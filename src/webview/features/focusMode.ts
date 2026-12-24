/**
 * Focus mode: hides the ribbon, Properties panel, meta bar and find bar while
 * writing, leaving a small Focus mode pill with an Exit button (Esc). Triggered
 * by the view.focusMode command (⋯ menu) or its shortcut.
 */

import { onExtensionEvent } from "../core/extensionEventBus";
import { createButton, createIcon } from "../core/uiDomButtons";
import "./focusMode.css";

export const FOCUS_MODE_CLASS = "flow-focus-mode";

let bar: HTMLElement | null = null;
let hint: HTMLElement | null = null;

function isPopupOpen(): boolean {
  return Array.from(
    document.querySelectorAll(
      '[role="menu"], .ui-popover, .ui-dialog, .ui-block-menu',
    ),
  ).some((el) => !el.closest("[hidden]"));
}

function documentName(): string {
  const leaf = (window.__editorDocumentFsPath ?? "")
    .split(/[\\/]/)
    .filter(Boolean)
    .pop();
  return leaf || "Untitled";
}

function buildBar(): HTMLElement {
  const el = document.createElement("div");
  el.className = "focus-mode-bar";
  el.setAttribute("role", "toolbar");
  el.setAttribute("aria-label", "Focus mode");
  const brand = document.createElement("span");
  brand.className = "focus-mode-brand";
  brand.appendChild(createIcon("flow-logo", 16));
  const doc = document.createElement("span");
  doc.className = "focus-mode-doc";
  doc.textContent = documentName();
  const dot = document.createElement("i");
  dot.className = "focus-mode-dot";
  dot.setAttribute("aria-hidden", "true");
  const pill = document.createElement("span");
  pill.className = "focus-mode-pill";
  pill.append(createIcon("target", 14), document.createTextNode("Focus mode"));
  const spacer = document.createElement("span");
  spacer.className = "focus-mode-spacer";
  const exit = createButton({
    label: (() => {
      const label = document.createElement("span");
      label.className = "focus-mode-exit-label";
      const kbd = document.createElement("kbd");
      kbd.textContent = "Esc";
      label.append(kbd, document.createTextNode("Exit focus"));
      return label;
    })(),
    variant: "ghost",
    size: "sm",
    iconStart: "screen-normal",
    extraClass: "focus-mode-exit",
    onClick: exitFocusMode,
  });
  exit.setAttribute("aria-label", "Exit focus (Esc)");
  exit.title = "Exit focus (Esc)";
  el.append(brand, doc, dot, pill, spacer, exit);
  return el;
}

function buildHint(): HTMLElement {
  const el = document.createElement("div");
  el.className = "focus-mode-hint";
  el.setAttribute("aria-hidden", "true");
  const item = (...parts: Array<string | Node>) => {
    const span = document.createElement("span");
    for (const part of parts) {
      if (typeof part === "string") span.append(document.createTextNode(part));
      else span.appendChild(part);
    }
    return span;
  };
  const kbd = (text: string) => {
    const k = document.createElement("kbd");
    k.textContent = text;
    return k;
  };
  el.append(
    item(kbd("Esc"), "Select current block"),
    item(kbd("⇧↑"), kbd("⇧↓"), "Extend selection"),
    item(kbd("⌘↩"), "Collapse section"),
    item(kbd("Enter"), "Edit"),
  );
  return el;
}

export function enterFocusMode(): void {
  document.body.classList.add(FOCUS_MODE_CLASS);
  if (!bar?.isConnected) {
    bar = buildBar();
    document.body.appendChild(bar);
  }
  if (!hint?.isConnected) {
    hint = buildHint();
    document.body.appendChild(hint);
  }
}

export function exitFocusMode(): void {
  document.body.classList.remove(FOCUS_MODE_CLASS);
  bar?.remove();
  bar = null;
  hint?.remove();
  hint = null;
}

export function toggleFocusMode(): void {
  if (document.body.classList.contains(FOCUS_MODE_CLASS)) exitFocusMode();
  else enterFocusMode();
}

export function isFocusMode(): boolean {
  return document.body.classList.contains(FOCUS_MODE_CLASS);
}

onExtensionEvent("toggleFocusMode", toggleFocusMode);

window.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || e.defaultPrevented || !isFocusMode()) return;
  if (isPopupOpen()) return;
  e.preventDefault();
  e.stopPropagation();
  exitFocusMode();
});
