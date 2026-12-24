/**
 * Author: Flux Software
 *
 * Licensed under the GNU Affero General Public License v3.0 (AGPL-3.0). See LICENSE file in the project root for details.
 *
 * @fileoverview Mounts the editor's two toolbars:
 * - the main toolbar (`createFormattingToolbar`), grouped as
 *   File (Save, Save to Git, Export ▾) | History (Undo, Redo) | Text style |
 *   Format | Blocks (lists, quote, code) | Insert (Table, Insert ▾) | Ask AI,
 *   then » for groups that do not fit, and on the right Open as text, Copy
 *   link, Present, Properties and the ⋯ menu;
 * - the contextual selection bar (`createFloatingFormattingBar`), whose
 *   contents follow the selection: text, table or image.
 *
 * What each button says and does comes from the editor command registry
 * (ADR 0013); see `toolbar/toolbarGroups.ts` and `toolbar/selectionBarItems.ts`.
 *
 * @module BubbleMenuView
 */

import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import type { Editor } from "@tiptap/core";
import "./core/builtinCommands";
import type { FloatingBarController } from "./core/controllerTypes";
import { emitExtensionEvent } from "./core/extensionEventBus";
import { SelectionBar } from "./toolbar/components/SelectionBar";
import { Toolbar } from "./toolbar/components/Toolbar";
import { attachRovingToolbar } from "./toolbar/rovingToolbar";
import { refreshToolbars } from "./toolbar/hooks/useEditorState";
import { ensureCodiconFont } from "./utils/toolbarIcons";
import { applyThemeScope, onFlowThemeChange } from "./shared/flowTheme";

/** Closes every open toolbar menu and popover. */
export function closeAllDropdowns(): void {
  emitExtensionEvent("toolbar:close-all");
}

/** Re-reads editor state in both toolbars (active marks, dirty state, labels). */
export function updateToolbarStates(): void {
  refreshToolbars();
}

/** Clicks on bar backgrounds must not take focus away from the editor. */
function keepEditorFocus(host: HTMLElement): void {
  host.addEventListener("mousedown", (e) => {
    const target = e.target as HTMLElement | null;
    if (!target?.closest("button, input, textarea, select, [role='menu']")) {
      e.preventDefault();
    }
  });
}

/**
 * Creates the selection bar. It exists before the TipTap editor does (the
 * BubbleMenu extension needs a stable element when it is configured), so it is
 * filled in by `attach()` once the editor is available.
 */
export function createFloatingFormattingBar(): FloatingBarController {
  ensureCodiconFont();

  const element = document.createElement("div");
  element.className = "floating-formatting-bar ui-floating-bar";
  element.setAttribute("role", "toolbar");
  element.setAttribute("aria-label", "Selection formatting");

  let root: Root | null = null;
  let detach: (() => void) | null = null;
  let offTheme: (() => void) | null = null;

  const destroy = () => {
    offTheme?.();
    offTheme = null;
    detach?.();
    detach = null;
    root?.unmount();
    root = null;
  };

  return {
    element,
    attach: (editor: Editor) => {
      if (root) return;
      const syncScope = () => applyThemeScope(element, editor.view.dom);
      syncScope();
      offTheme = onFlowThemeChange(syncScope);
      root = createRoot(element);
      const mounted = root;
      flushSync(() => mounted.render(createElement(SelectionBar, { editor })));
      keepEditorFocus(element);
      detach = attachRovingToolbar(element, {
        returnFocus: () =>
          editor.commands.focus(null, { scrollIntoView: false }),
      });
      editor.on("destroy", destroy);
    },
    refresh: updateToolbarStates,
    destroy,
  };
}

/** Creates the main toolbar and mounts it. */
export function createFormattingToolbar(editor: Editor): HTMLElement {
  ensureCodiconFont();

  const toolbar = document.createElement("div");
  toolbar.className = "formatting-toolbar";
  keepEditorFocus(toolbar);

  const root = createRoot(toolbar);
  flushSync(() => root.render(createElement(Toolbar, { editor })));

  window.showAboutModal = () => {
    emitExtensionEvent("auxToolbarShowAbout");
  };

  editor.on("destroy", () => {
    root.unmount();
  });

  return toolbar;
}
