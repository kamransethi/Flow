/**
 * Text color utilities for the formatting toolbar.
 * The palette (names and the hex each writes to the file) lives in
 * src/shared/textColorPalette.ts.
 */

import type { Editor } from "@tiptap/core";
import {
  TEXT_COLOR_FILE_HEX,
  TEXT_COLOR_NAMES,
  textColorNameForHex,
  type TextColorName,
} from "../../shared/textColorPalette";

export type TextColorOption = {
  label: string;
  /** Hex written to the file; empty for "Default" (removes the colour). */
  value: string;
  /** Palette name; null for "Default". */
  name: TextColorName | null;
};

const FLOATING_COLOR_STORAGE_KEY = "flow-floating-font-color";
const DEFAULT_FLOATING_TEXT_COLOR = TEXT_COLOR_FILE_HEX.blue;

function labelFor(name: TextColorName): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export const TEXT_COLOR_OPTIONS: TextColorOption[] = [
  { label: "Default", value: "", name: null },
  ...TEXT_COLOR_NAMES.map((name) => ({
    label: labelFor(name),
    value: TEXT_COLOR_FILE_HEX[name],
    name,
  })),
];

export function normalizeColor(value: string | null | undefined): string {
  return (value || "").trim().toLowerCase();
}

/** The CSS colour to paint for a stored value: a theme token when known. */
export function textColorCssValue(value: string | null | undefined): string {
  const name = textColorNameForHex(value);
  return name ? `var(--text-color-${name})` : (value || "").trim();
}

/**
 * The option a stored colour belongs to: legacy Material hexes resolve to the
 * nearest name so the picker shows them as selected.
 */
export function textColorOptionValue(value: string | null | undefined): string {
  const name = textColorNameForHex(value);
  return name
    ? normalizeColor(TEXT_COLOR_FILE_HEX[name])
    : normalizeColor(value);
}

export function getPreferredTextColor(): string {
  const stored = localStorage.getItem(FLOATING_COLOR_STORAGE_KEY);
  const name = textColorNameForHex(stored);
  return name ? TEXT_COLOR_FILE_HEX[name] : DEFAULT_FLOATING_TEXT_COLOR;
}

export function setPreferredTextColor(value: string): void {
  if (value) {
    localStorage.setItem(FLOATING_COLOR_STORAGE_KEY, value);
  }
}

export function getEditorTextColor(editor: Editor): string {
  const attrs = editor.getAttributes("textStyle") as { color?: string };
  return attrs?.color || "";
}

export function applyTextColor(editor: Editor, value: string): void {
  if (!value) {
    editor.chain().focus().unsetColor().run();
    return;
  }
  editor.chain().focus().setColor(value).run();
}
