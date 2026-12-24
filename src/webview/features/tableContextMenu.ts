/**
 * Author: Flux Software
 *
 * Table context menu for the WYSIWYG markdown editor.
 * Shows on right-click inside a table cell: spelling suggestions when a word
 * is flagged, clipboard actions, one icon strip (insert, and delete in red),
 * Row, Column and Table submenus, Ask AI (while text AI is on), link and Clear
 * cells. Every action is a table EditorCommand (spec 138).
 *
 * @module tableContextMenu
 */

import type { Editor } from "@tiptap/core";
import type { SelectionBookmark } from "@tiptap/pm/state";
import {
  commandMenuEntry,
  openContextMenu,
  type ContextMenuEntry,
  type ContextMenuHandle,
  type StripButtonEntry,
  type SubmenuEntry,
} from "../core/uiDomContextMenu";
import "../core/tableCommands";
import {
  commandShortcutLabel,
  formatShortcut,
  getCommandMeta,
  getEditorCommand,
  type EditorCommandId,
} from "../core/editorCommands";
import { devLog } from "../utils/devLog";
import { clipboardEntries } from "../core/contextMenuClipboard";
import {
  askAiEntry,
  spellCheckEntries,
  type SpellCheckContext,
} from "./contextMenuSections";

interface TableContextMenuController {
  show: (x: number, y: number) => void;
  hide: () => void;
  destroy: () => void;
  updateSpellContext: (ctx: SpellCheckContext | null) => void;
}

const cid = (id: string) => id as EditorCommandId;

const INSERT_BUTTONS = [
  "row.insertAbove",
  "row.insertBelow",
  "column.insertLeft",
  "column.insertRight",
];
const DELETE_BUTTONS = ["row.delete", "column.delete", "table.delete"];

/** An icon button: the registry entry plus label, shortcut and Undo hint as tooltip. */
function stripButton(editor: Editor, id: string): StripButtonEntry {
  const entry = commandMenuEntry(editor, cid(id));
  const shortcut = commandShortcutLabel(cid(id));
  const lines = [shortcut ? `${entry.label}   ${shortcut}` : entry.label];
  if (getCommandMeta(id)?.danger) {
    lines.push(`Undo with ${formatShortcut({ mod: true, key: "Z" })}`);
  }
  return { ...entry, shortcut: undefined, tooltip: lines.join("\n") };
}

function submenu(
  id: string,
  label: string,
  icon: string,
  items: ContextMenuEntry[],
): SubmenuEntry {
  return { type: "submenu", id, label, icon, items };
}

/** A registry command as a radio or checkbox item that follows `isActive`. */
function toggleEntry(
  editor: Editor,
  id: string,
  type: "radio" | "checkbox",
): ContextMenuEntry {
  return {
    ...commandMenuEntry(editor, cid(id)),
    type,
    checked: getEditorCommand(cid(id))?.isActive?.(editor) ?? false,
    ...(type === "radio" ? { group: "table-align" } : {}),
  };
}

/** Entries of the table menu for the editor's current table selection. */
export function tableMenuEntries(
  editor: Editor,
  spell: SpellCheckContext | null,
): ContextMenuEntry[] {
  const askAi = askAiEntry(editor);
  const item = (id: string) => commandMenuEntry(editor, cid(id));
  const inPanels = getEditorCommand("table.toTable")?.isEnabled?.(editor);
  return [
    ...spellCheckEntries(editor, spell),
    ...clipboardEntries(editor),
    { type: "separator" },
    {
      type: "strip",
      label: "Table structure",
      groups: [
        INSERT_BUTTONS.map((id) => stripButton(editor, id)),
        DELETE_BUTTONS.map((id) => stripButton(editor, id)),
      ],
    },
    { type: "separator" },
    submenu("table.row", "Row", "table-row-insert", [
      item("row.moveUp"),
      item("row.moveDown"),
    ]),
    submenu("table.column", "Column", "table-column-insert", [
      item("column.moveLeft"),
      item("column.moveRight"),
      toggleEntry(editor, "column.alignLeft", "radio"),
      toggleEntry(editor, "column.alignCentre", "radio"),
      toggleEntry(editor, "column.alignRight", "radio"),
    ]),
    submenu("table.table", "Table", "table", [
      item("table.sortAscending"),
      item("table.sortDescending"),
      toggleEntry(editor, "table.headerRow", "checkbox"),
      item("table.exportCsv"),
      item(inPanels ? "table.toTable" : "table.toPanels"),
    ]),
    { type: "separator" },
    // Ask AI only while text AI is on (ADR 0016).
    ...(askAi ? [askAi] : []),
    item("link.edit"),
    item("table.clearCells"),
  ];
}

export function createTableContextMenu(
  editor: Editor,
): TableContextMenuController {
  // A bookmark can resolve against the current document and is safer than
  // retaining a Selection object whose resolved positions may become stale.
  let contextSelection: SelectionBookmark | null = null;
  let spell: SpellCheckContext | null = null;
  let open: ContextMenuHandle | null = null;

  const restoreContextSelection = () => {
    if (contextSelection == null) return;

    try {
      const selection = contextSelection.resolve(editor.state.doc);
      if (!editor.state.selection.eq(selection)) {
        devLog("[Flow] restoreContextSelection: restoring table selection");
        editor.view.dispatch(editor.state.tr.setSelection(selection));
      }
      editor.view.focus();
    } catch (err) {
      console.error("[Flow] restoreContextSelection failed:", err);
      try {
        editor.view.focus();
      } catch {
        // ignore
      }
    }
  };

  const hide = () => {
    open?.close();
    open = null;
  };

  return {
    show(x: number, y: number) {
      hide();
      // Snapshot the full selection now, before the menu takes focus. This
      // preserves a CellSelection (several rows or columns) so that delete-row
      // and delete-column act on the whole range.
      contextSelection = editor.state.selection.getBookmark();
      open = openContextMenu({ x, y }, tableMenuEntries(editor, spell), {
        label: "Table context menu",
        restoreFocus: restoreContextSelection,
        origin: editor.view.dom,
        onClose: () => {
          contextSelection = null;
        },
      });
    },
    hide,
    destroy: hide,
    updateSpellContext(ctx: SpellCheckContext | null) {
      spell = ctx;
    },
  };
}

import { registerEditorFeature } from "../core/featureRegistry";

registerEditorFeature("tableContextMenu", {
  onInit(editor, ctx) {
    const ctrl = createTableContextMenu(editor);
    ctx.setState({ ui: { tableContextMenuCtrl: ctrl } });
    return () => ctrl.destroy?.();
  },
});
