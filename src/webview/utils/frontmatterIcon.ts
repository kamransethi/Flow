/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * The frontmatter `icon:` button shared by the meta-bar chip (editor.ts) and
 * the properties pane (features/inspector/frontmatterFields.ts). The value is an icon id
 * (spec 121 C1): bare `rocket` for a codicon, `ph:acorn` / `fa6-solid:house`
 * for the SVG sets. Older documents may hold an emoji, which is shown as
 * text.
 */

import { emitExtensionEvent } from "../core/extensionEventBus";
import { ICON_SET_IDS, parseIconId } from "../../shared/iconRef";
import type { FrontmatterPropertyChange } from "../core/frontmatterService";
import { renderIcon } from "../core/iconSets";
import { showIconPicker } from "./iconPicker";

const ICON_KEY = "icon";

/** Renders a frontmatter icon value: any icon id via `renderIcon`, else plain text. */
export function renderFrontmatterIcon(
  value: string,
  className?: string,
): HTMLElement {
  if (parseIconId(value)) return renderIcon(value, className);
  const span = document.createElement("span");
  span.textContent = value;
  if (className) span.className = className;
  return span;
}

function dispatchChange(change: FrontmatterPropertyChange): void {
  emitExtensionEvent("flowPropertyChange", change);
}

export interface FrontmatterIconButtonOptions {
  /** Class of the `<button>`. */
  className: string;
  /** Class added to the rendered icon. */
  iconClassName?: string;
  /** Text shown when there is no icon. Default: empty. */
  placeholder?: string;
}

/**
 * A button showing the current icon. Click opens the picker with every icon
 * set (context `"frontmatter"`); picking sets `icon:`, "Remove icon" deletes
 * the key. Both go out as a `flowPropertyChange` event.
 */
export function createFrontmatterIconButton(
  initialValue: string,
  options: FrontmatterIconButtonOptions,
): HTMLButtonElement {
  let value = initialValue;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = options.className;

  const render = (): void => {
    const label = value ? "Change icon" : "Set icon";
    btn.title = label;
    btn.setAttribute("aria-label", label);
    if (value) {
      btn.replaceChildren(renderFrontmatterIcon(value, options.iconClassName));
    } else {
      btn.replaceChildren();
      btn.textContent = options.placeholder ?? "";
    }
  };
  render();

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    showIconPicker(btn, {
      sets: ICON_SET_IDS,
      context: "frontmatter",
      current: value || null,
      allowRemove: value !== "",
      onSelect: (id) => {
        value = id;
        render();
        dispatchChange({ key: ICON_KEY, value: id });
      },
      onRemove: () => {
        value = "";
        render();
        dispatchChange({ key: ICON_KEY, remove: true });
      },
    });
  });
  return btn;
}
