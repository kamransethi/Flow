/**
 * In-editor Settings overlay.
 *
 * Mounts the same React `SettingsPanel` used by the standalone settings tab,
 * but as a full-viewport overlay layered on top of the editor webview — so
 * Settings opens "on top of the current window" instead of in a separate tab.
 *
 * Messaging reuses the editor's already-acquired VS Code API (getVscodeApi is a
 * module singleton): the panel posts settings.* / quickPrompts.* / updateSetting
 * messages that the extension host routes via settingsBridgeHandler back to the
 * shared handleSettingsMessage. Results arrive on `window` "message" events,
 * which the SettingsPanel component already listens for.
 *
 * React + the settings component tree are dynamically imported so their cost is
 * paid only the first time Settings is opened, not on editor startup.
 */

import { createElement } from "react";
import type { Root } from "react-dom/client";
import "./settingsOverlay.css";
import { lockBodyScroll } from "./core/dialogSystem";
import type { SettingsTarget } from "../shared/settingsPages";

let overlayRoot: Root | null = null;
let container: HTMLElement | null = null;
let opening = false;
let unlockScroll: (() => void) | null = null;
let openCount = 0;

function ensureContainer(): HTMLElement {
  if (!container) {
    container = document.createElement("div");
    container.className = "settings-overlay";
    container.setAttribute("hidden", "");
    // Backdrop clicks intentionally do NOT close the dialog — matches
    // DialogSystem's `.overlay` (see core/dialogSystem.ts): only the panel's
    // own Escape handler or its ✕ button may dismiss it. See
    // harness/docs/DESIGN.md § 7 (Dialogs).
    document.body.appendChild(container);
  }
  return container;
}

async function renderPanel(
  target: SettingsTarget | undefined,
  isOpen: boolean,
): Promise<void> {
  const [{ createRoot }, { SettingsPanel }] = await Promise.all([
    import("react-dom/client"),
    import("./chrome/settings/SettingsPanel"),
  ]);
  if (!container) return;
  if (!overlayRoot) {
    overlayRoot = createRoot(container);
  }
  overlayRoot.render(
    createElement(SettingsPanel, {
      onClose: closeSettingsOverlay,
      target,
      openId: openCount,
      isOpen,
    }),
  );
}

/**
 * Opens Settings over the editor. With no target the panel keeps (or restores)
 * the page the user last visited; a target selects a page and optionally a row.
 * Every open asks the host for fresh values.
 */
export async function openSettingsOverlay(
  target?: SettingsTarget,
): Promise<void> {
  if (opening) return;
  opening = true;
  try {
    const el = ensureContainer();
    el.removeAttribute("hidden");
    document.body.classList.add("settings-overlay-open");
    if (!unlockScroll) unlockScroll = lockBodyScroll();
    openCount += 1;
    await renderPanel(target, true);
  } finally {
    opening = false;
  }
}

export function closeSettingsOverlay(): void {
  if (container) container.setAttribute("hidden", "");
  document.body.classList.remove("settings-overlay-open");
  unlockScroll?.();
  unlockScroll = null;
  // The React tree is intentionally left mounted for instant reopen; it is
  // inert while the container is hidden.
  if (overlayRoot) void renderPanel(undefined, false);
}

export function isSettingsOverlayOpen(): boolean {
  return !!container && !container.hasAttribute("hidden");
}
