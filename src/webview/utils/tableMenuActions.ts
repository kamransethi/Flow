/**
 * Table actions as plain data for the surfaces that render `MenuAction`s (the
 * right-click strip and submenus, the selection bar). Label, icon, danger flag,
 * enabled state and disabled reason all come from the table EditorCommands
 * (ADR 0013, spec 138); nothing here types a label.
 *
 * `run` returns false when the action does not apply to the current selection,
 * so callers can report the failure instead of closing silently.
 */

import type { Editor } from "@tiptap/core";
import "../core/tableCommands";
import {
  commandIcon,
  commandLabel,
  getCommandMeta,
  getEditorCommand,
  runEditorCommand,
  type EditorCommandId,
} from "../core/editorCommands";
import type { MenuAction } from "../core/uiDomContextMenu";

export type { MenuAction };
export { insertRowAbove, isSelectionInHeaderRow } from "./tableHeaderRowInsert";

/** A registry command as a menu action; it refuses to run while disabled. */
export function tableCommandAction(
  editor: Editor,
  id: EditorCommandId,
): MenuAction {
  const command = getEditorCommand(id);
  return {
    id,
    label: commandLabel(id),
    icon: commandIcon(id),
    danger: getCommandMeta(id)?.danger,
    isEnabled: () => command?.isEnabled?.(editor) ?? true,
    disabledReason: getCommandMeta(id)?.disabledReason,
    run: () => {
      if (!command || command.isEnabled?.(editor) === false) return false;
      runEditorCommand(id, editor);
      return true;
    },
  };
}

const actions = (editor: Editor, ids: readonly string[]): MenuAction[] =>
  ids.map((id) => tableCommandAction(editor, id as EditorCommandId));

export const ROW_ACTION_IDS = [
  "row.insertAbove",
  "row.insertBelow",
  "row.moveUp",
  "row.moveDown",
  "row.delete",
] as const;

export const COLUMN_ACTION_IDS = [
  "column.insertLeft",
  "column.insertRight",
  "column.moveLeft",
  "column.moveRight",
  "column.delete",
] as const;

export const COLUMN_ALIGN_IDS = [
  "column.alignLeft",
  "column.alignCentre",
  "column.alignRight",
] as const;

export const SORT_ACTION_IDS = [
  "table.sortAscending",
  "table.sortDescending",
] as const;

export const TABLE_ACTION_IDS = [
  "table.exportCsv",
  "table.toPanels",
  "table.toTable",
  "table.delete",
] as const;

export const tableRowActions = (editor: Editor): MenuAction[] =>
  actions(editor, ROW_ACTION_IDS);

export const tableColumnActions = (editor: Editor): MenuAction[] =>
  actions(editor, COLUMN_ACTION_IDS);

export const tableSortActions = (editor: Editor): MenuAction[] =>
  actions(editor, SORT_ACTION_IDS);

/** Whole-table actions: export, panel conversion and delete (danger, last). */
export const tableActions = (editor: Editor): MenuAction[] =>
  actions(editor, TABLE_ACTION_IDS);
