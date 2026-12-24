/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 *
 * @fileoverview Emoji picker powered by emoji-picker-element web component.
 * Provides a lightweight, accessible emoji picker with search, categories,
 * skin tone support, and favorites — all via a Shadow DOM web component.
 *
 * @module emojiPicker
 */

import type { Editor } from "@tiptap/core";
import "emoji-picker-element";
import { applyThemeScope, getFlowTheme } from "../shared/flowTheme";
import { activateExclusive } from "../core/exclusiveOverlay";

let pickerOverlay: HTMLElement | null = null;
let removePickerListeners: (() => void) | null = null;
let currentEditor: Editor | null = null;
let disposeExclusive: (() => void) | null = null;

/**
 * Apply our editor theme variables to the emoji picker via its CSS custom properties.
 */
function applyPickerTheme(picker: HTMLElement): void {
  const style = getComputedStyle(picker);
  const bg = style.getPropertyValue("--md-dropdown-bg").trim();
  const fg = style.getPropertyValue("--md-dropdown-fg").trim();
  const borderColor = style.getPropertyValue("--md-dropdown-border").trim();
  const inputFg = style.getPropertyValue("--md-input-fg").trim();
  const accent = style.getPropertyValue("--md-button-bg").trim();
  const hoverBg = style.getPropertyValue("--md-hover-bg").trim();

  if (bg) picker.style.setProperty("--background", bg);
  if (fg) picker.style.setProperty("--category-font-color", fg);
  if (borderColor) picker.style.setProperty("--border-color", borderColor);
  if (borderColor)
    picker.style.setProperty("--input-border-color", borderColor);
  if (inputFg) picker.style.setProperty("--input-font-color", inputFg);
  if (accent) picker.style.setProperty("--indicator-color", accent);
  if (hoverBg) picker.style.setProperty("--button-hover-background", hoverBg);
  picker.style.setProperty("--border-radius", "12px");
}

const PICKER_WIDTH = 352;
const PICKER_HEIGHT = 400;
const PICKER_MARGIN = 4;

/** An element to sit under, or a viewport point to open at. */
export type EmojiPickerAnchor = HTMLElement | { x: number; y: number };

function positionContainer(
  container: HTMLElement,
  anchor: EmojiPickerAnchor,
): void {
  let top: number;
  let left: number;
  if (anchor instanceof HTMLElement) {
    const rect = anchor.getBoundingClientRect();
    top = rect.bottom + PICKER_MARGIN;
    left = rect.left + rect.width / 2 - PICKER_WIDTH / 2;
  } else {
    top = anchor.y;
    left = anchor.x;
  }
  container.style.position = "fixed";
  container.style.top = `${Math.max(
    PICKER_MARGIN,
    Math.min(top, window.innerHeight - PICKER_HEIGHT - PICKER_MARGIN),
  )}px`;
  container.style.left = `${Math.max(
    PICKER_MARGIN,
    Math.min(left, window.innerWidth - PICKER_WIDTH - PICKER_MARGIN),
  )}px`;
}

const SEARCH_FOCUS_ATTEMPTS = 30;

/**
 * Puts focus in the picker's search field. The web component renders it into
 * its shadow root a moment after it is attached, so retry a few frames.
 */
function focusSearchWhenReady(picker: HTMLElement, overlay: HTMLElement): void {
  let attempts = 0;
  const tryFocus = () => {
    if (pickerOverlay !== overlay) return;
    const input = picker.shadowRoot?.querySelector<HTMLInputElement>("input");
    if (input) {
      input.focus();
      return;
    }
    if ((attempts += 1) < SEARCH_FOCUS_ATTEMPTS) {
      requestAnimationFrame(tryFocus);
    }
  };
  requestAnimationFrame(tryFocus);
}

interface OpenPickerOptions {
  anchor?: EmojiPickerAnchor;
  onPick: (emoji: string) => void;
  /** The editor that gets focus back when the picker closes. */
  editor?: Editor;
}

function openPicker(opts: OpenPickerOptions): void {
  // Toggle: a second request while open closes the picker.
  if (pickerOverlay) {
    closeEmojiPicker();
    return;
  }

  currentEditor = opts.editor ?? null;
  const anchorEl = opts.anchor instanceof HTMLElement ? opts.anchor : null;

  const overlay = document.createElement("div");
  overlay.className = "emoji-picker-overlay";
  applyThemeScope(overlay, anchorEl ?? opts.editor?.view?.dom ?? null);

  const container = document.createElement("div");
  container.className = "emoji-picker-container";
  container.setAttribute("role", "dialog");
  container.setAttribute("aria-label", "Insert emoji");

  const picker = document.createElement("emoji-picker") as HTMLElement & {
    dataSource?: string;
  };
  picker.className = "light";

  // The CSP only allows vscode-resource: URIs, so CDN and relative paths are
  // both blocked; the extension host injects a webview-safe one.
  const emojiDataUri = window.flowEmojiDataUri;
  if (emojiDataUri) {
    picker.dataSource = emojiDataUri;
  }

  picker.addEventListener("emoji-click", ((e: CustomEvent) => {
    const unicode = e.detail?.unicode;
    if (unicode) opts.onPick(unicode);
    closeEmojiPicker();
  }) as EventListener);

  // Prevent mousedown from stealing focus from editor
  container.addEventListener("mousedown", (e) => {
    if (e.target === container) e.preventDefault();
  });

  container.appendChild(picker);
  if (opts.anchor) positionContainer(container, opts.anchor);

  overlay.appendChild(container);
  document.body.appendChild(overlay);
  pickerOverlay = overlay;
  picker.className = getFlowTheme(picker) === "dark" ? "dark" : "light";
  applyPickerTheme(picker);
  disposeExclusive = activateExclusive({
    anchor:
      opts.anchor instanceof Element ? opts.anchor : (opts.anchor ?? null),
    close: closeEmojiPicker,
    el: overlay,
  });
  focusSearchWhenReady(picker, overlay);

  const handleOutsideClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    // The anchor button handles its own toggle.
    if (
      pickerOverlay &&
      !pickerOverlay.contains(target) &&
      !anchorEl?.contains(target)
    ) {
      closeEmojiPicker();
    }
  };

  const handleEsc = (e: KeyboardEvent) => {
    if (e.key === "Escape") closeEmojiPicker();
  };

  document.addEventListener("mousedown", handleOutsideClick);
  document.addEventListener("keydown", handleEsc);

  removePickerListeners = () => {
    document.removeEventListener("mousedown", handleOutsideClick);
    document.removeEventListener("keydown", handleEsc);
  };
}

/**
 * Show the emoji picker under the toolbar button, or at a viewport point.
 * The one picker: the toolbar, the slash menu and the context menu all reach
 * it through the `emoji.insert` command.
 */
export function showEmojiPicker(
  editor: Editor,
  anchor?: EmojiPickerAnchor,
): void {
  openPicker({
    anchor,
    editor,
    onPick: (unicode) => {
      editor.chain().focus().insertContent(unicode).run();
    },
  });
}

export function closeEmojiPicker(): void {
  disposeExclusive?.();
  disposeExclusive = null;
  if (pickerOverlay) {
    removePickerListeners?.();
    removePickerListeners = null;
    pickerOverlay.remove();
    pickerOverlay = null;
  }
  if (currentEditor) {
    // Return focus to editor to prevent toolbar disabling/caret loss
    currentEditor.commands.focus();
    currentEditor = null;
  }
}

import { registerEditorCommand } from "../core/editorCommands";

function caretAnchor(editor: Editor): EmojiPickerAnchor | undefined {
  try {
    const caret = editor.view.coordsAtPos(editor.state.selection.head);
    return { x: caret.left, y: caret.bottom + PICKER_MARGIN };
  } catch {
    return undefined;
  }
}

registerEditorCommand({
  id: "emoji.insert",
  run: (editor, args) => {
    showEmojiPicker(editor, args?.anchor ?? caretAnchor(editor));
  },
});
