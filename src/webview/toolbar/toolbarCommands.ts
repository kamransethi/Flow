/**
 * Adapters from the editor command registry to toolbar buttons and menu
 * entries. Labels, icons and shortcuts always come from the registry
 * (ADR 0013); nothing here types a label for a registered command.
 */

import type { Editor } from "@tiptap/core";
import {
  commandIcon,
  commandLabel,
  commandShortcutLabel,
  getCommandMeta,
  getEditorCommand,
  runEditorCommand,
  type EditorCommandId,
} from "../core/editorCommands";
import type { MenuItemEntry } from "../core/uiDomOverlays";
import type { ToolbarButtonItem } from "./toolbarTypes";

const FALLBACK_REASON = "Not available here";

/**
 * Hands the keyboard back to the editor with the selection it had before the
 * toolbar was clicked, so the command acts on that selection.
 */
export function restoreEditorSelection(editor: Editor): void {
  if (!editor.view.hasFocus()) {
    editor.commands.focus();
  }
}

/** Runs a registry command after restoring the last selection. */
export function runCommandOnSelection(
  editor: Editor,
  id: EditorCommandId,
): void {
  restoreEditorSelection(editor);
  runEditorCommand(id, editor);
}

function isCommandEnabled(editor: Editor, id: EditorCommandId): boolean {
  return getEditorCommand(id)?.isEnabled?.(editor) ?? true;
}

export function isCommandActive(editor: Editor, id: EditorCommandId): boolean {
  return getEditorCommand(id)?.isActive?.(editor) ?? false;
}

/** Why a command is unavailable; the reason lives in its metadata (FR-043). */
function disabledReason(id: EditorCommandId): string {
  return getCommandMeta(id)?.disabledReason ?? FALLBACK_REASON;
}

export interface CommandButtonOptions {
  showLabel?: boolean;
  className?: string;
  /** Item key; defaults to the command id. */
  itemId?: string;
  /** Overflow rank (spec 124); absent never hides. */
  hideRank?: ToolbarButtonItem["hideRank"];
  /** Announce the button as a toggle even if the command registers later. */
  toggle?: boolean;
  /** Runs on a long press; the following click is swallowed. */
  longPress?: () => void;
  tooltip?: string;
}

/** "Edit link" with the caret or selection on a link, "Insert link" otherwise. */
export function linkEditLabel(editor: Editor): string {
  return editor.isActive("link") ? "Edit link" : commandLabel("link.edit");
}

/** A toolbar button whose label, icon and shortcut come from the registry. */
export function commandButton(
  editor: Editor,
  id: EditorCommandId,
  options: CommandButtonOptions = {},
): ToolbarButtonItem {
  return {
    type: "button",
    id: options.itemId ?? id,
    label: id === "link.edit" ? () => linkEditLabel(editor) : commandLabel(id),
    icon: commandIcon(id),
    shortcut: commandShortcutLabel(id),
    showLabel: options.showLabel,
    className: options.className,
    hideRank: options.hideRank,
    tooltip: options.tooltip,
    longPress: options.longPress,
    run: () => runCommandOnSelection(editor, id),
    isActive:
      options.toggle || getEditorCommand(id)?.isActive
        ? () => isCommandActive(editor, id)
        : undefined,
    isEnabled: () => isCommandEnabled(editor, id),
    disabledReason: disabledReason(id),
  };
}

export interface CommandEntryOptions {
  /** Radio items show a check for the current state and no icon. */
  radio?: boolean;
  /** Overrides the registry's `danger` flag. */
  danger?: boolean;
}

/** A menu item for a registry command. */
export function commandEntry(
  editor: Editor,
  id: EditorCommandId,
  options: CommandEntryOptions = {},
): MenuItemEntry {
  const meta = getCommandMeta(id);
  const enabled = isCommandEnabled(editor, id);
  const shared = {
    id,
    label: id === "link.edit" ? linkEditLabel(editor) : commandLabel(id),
    shortcut: commandShortcutLabel(id),
    danger: options.danger ?? meta?.danger,
    disabled: !enabled,
    disabledReason: enabled ? undefined : disabledReason(id),
    onSelect: () => runCommandOnSelection(editor, id),
  };

  if (options.radio) {
    return {
      ...shared,
      type: "radio",
      group: "turn-into",
      checked: isCommandActive(editor, id),
    };
  }

  return { ...shared, type: "item", icon: commandIcon(id) };
}
