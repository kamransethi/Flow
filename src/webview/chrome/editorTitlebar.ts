/**
 * Flow shell header above the editor ribbon: brand mark, document identity,
 * the shared Unsaved pill, command search entry, settings and account
 * initials. Plain DOM on shared tokens so the editor webview (not React) can
 * mount it before the toolbar.
 */
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import { PRODUCT } from "../../shared/productIdentity";
import { onExtensionEvent } from "../core/extensionEventBus";
import { hasDirtyExternalDrafts } from "../core/pendingExternalWrites";
import { createIcon, createIconButton } from "../core/uiDomButtons";
import {
  getDocumentIdentity,
  resolveDocumentIdentity,
} from "../core/documentIdentity";
import { isMac } from "../utils/platform";

export interface EditorTitlebarOptions {
  onSettings: () => void;
  onSearch?: () => void;
}

export interface EditorTitlebarController {
  el: HTMLElement;
  destroy(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function isDirty(): boolean {
  return Boolean(window.__docDirty) || hasDirtyExternalDrafts();
}

export function createEditorTitlebar(
  options: EditorTitlebarOptions,
): EditorTitlebarController {
  const identity = resolveDocumentIdentity(
    getDocumentIdentity(),
    window.__editorDocumentFsPath,
  );

  const header = el("header", "flow-titlebar");
  header.setAttribute("data-flow-shell", "editor");

  const brand = el("span", "flow-brandmark");
  brand.appendChild(createIcon("flow-logo", 16));

  const doc = el("div", "flow-doc-id");
  const name = el("span", "flow-doc-name", identity.name);
  const dot = el("span", "flow-title-dot");
  dot.setAttribute("aria-hidden", "true");
  const sub = el("span", "flow-doc-sub", identity.subtitle);
  dot.hidden = identity.subtitle === "";
  sub.hidden = identity.subtitle === "";
  doc.append(name, dot, sub);

  const unsaved = el("span", "flow-unsaved");
  unsaved.setAttribute("role", "status");
  unsaved.setAttribute("aria-live", "polite");
  const unsavedDot = el("i");
  unsavedDot.setAttribute("aria-hidden", "true");
  const shortcut = el("kbd", undefined, isMac ? "⌘S" : "Ctrl S");
  unsaved.append(
    unsavedDot,
    document.createTextNode("Unsaved changes"),
    shortcut,
  );
  const syncDirty = (payload?: { dirty?: boolean }): void => {
    unsaved.hidden = !(payload?.dirty === true || isDirty());
  };
  syncDirty();

  const spacer = el("span", "flow-title-spacer");

  const search = el("button", "flow-cmd-search") as HTMLButtonElement;
  const chord = isMac ? "⌘⌥K" : "Ctrl Alt K";
  search.type = "button";
  search.title = `Search notes and commands (${chord})`;
  search.setAttribute("aria-label", "Search notes and commands");
  search.append(
    createIcon("search", 16),
    el("span", undefined, "Search notes and commands"),
    el("kbd", undefined, chord),
  );
  search.addEventListener("click", () => {
    if (options.onSearch) options.onSearch();
    else postTypedMessage(MessageType.OPEN_COMMAND_PALETTE, {});
  });

  const actions = el("div", "flow-title-actions");
  const settings = createIconButton({
    icon: "settings-gear",
    label: "Settings",
    size: "sm",
    extraClass: "flow-title-icon",
  });
  settings.addEventListener("click", options.onSettings);

  const avatar = el("span", "flow-avatar");
  avatar.title = PRODUCT.shortName;
  avatar.setAttribute("aria-label", PRODUCT.shortName);
  avatar.textContent = PRODUCT.shortName.slice(0, 2).toUpperCase();
  actions.append(settings, avatar);

  header.append(brand, doc, unsaved, spacer, search, actions);

  const offDirty = onExtensionEvent("documentDirtyChange", syncDirty);
  return {
    el: header,
    destroy: offDirty,
  };
}
