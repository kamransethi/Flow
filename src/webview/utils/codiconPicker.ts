/**
 * Codicon picker — codicon-only entry point to the shared icon picker
 * (spec 121 C4). The icon list, categories and search metadata come from
 * the generated icon index (see core/iconSets.ts); the picker UI lives in
 * iconPicker.ts.
 *
 * Usage:
 *   showCodiconPickerWithCallback(buttonEl, (name) => console.log(name), "quickPrompts");
 *
 * The onSelect callback receives the plain codicon name (e.g. "sparkle"),
 * suitable for storing and rendering via renderCodiconIcon().
 */

import { parseIconId, type IconPickerContext } from "../../shared/iconRef";
import { showIconPicker } from "./iconPicker";

/**
 * True when a string has the shape of a bare codicon name (`check`, `x`)
 * rather than an emoji or a qualified `set:name` id. Shape check only — it
 * does not consult the icon index.
 */
export function isCodiconName(icon: string): boolean {
  const ref = parseIconId(icon);
  return ref?.set === "codicon" && ref.name === icon;
}

/**
 * Creates a DOM element that renders a codicon or falls back to plain text
 * for legacy emoji icons.
 */
export function renderCodiconIcon(icon: string, className = ""): HTMLElement {
  if (isCodiconName(icon)) {
    const i = document.createElement("i");
    i.className = `codicon codicon-${icon}${className ? " " + className : ""}`;
    return i;
  }
  const span = document.createElement("span");
  span.textContent = icon;
  if (className) span.className = className;
  return span;
}

/**
 * Opens the icon picker with codicons only. `context` names the caller for
 * the picker's remembered-view bookkeeping (default `"default"`).
 */
export function showCodiconPickerWithCallback(
  anchorEl: HTMLElement,
  onSelect: (iconName: string) => void,
  context?: IconPickerContext,
): void {
  showIconPicker(anchorEl, { sets: ["codicon"], context, onSelect });
}
