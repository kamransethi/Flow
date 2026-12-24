/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * @file tableInsert.ts - Table insertion UI
 * @description "Insert table" opens the grid-hover picker (spec 127 L7); its
 * "Custom size…" item opens the rows/columns dialog for bigger tables. Both
 * insert through `insertTableOfSize`, so their tables serialise identically.
 */

import type { Editor } from "@tiptap/core";
import { DialogSystem } from "../core/dialogSystem";
import type { DialogFormHandle } from "../core/dialogForm";
import { registerEditorCommand } from "../core/editorCommands";
import { DEFAULT_TABLE_SIZE, type TableSize } from "../core/tablePickerModel";
import {
  openTablePicker,
  type TablePickerHandle,
} from "../core/uiDomTablePicker";
import type { FloatAnchor } from "../core/uiDomOverlays";

/**
 * Table Insert Dialog state
 */
let currentEditor: Editor | null = null;
let isOpen = false;
let currentHandle: DialogFormHandle | null = null;

// Bounds for table dimensions
const MIN_COLS = 1;
const MAX_COLS = 10;
const MIN_ROWS = 1;
const MAX_ROWS = 20;

function focusEditor(editor: Editor | null) {
  try {
    const chain = editor?.chain?.();
    const maybeFocused =
      typeof chain?.focus === "function" ? chain.focus() : chain;
    if (typeof maybeFocused?.run === "function") {
      maybeFocused.run();
    }
  } catch (error) {
    console.warn(
      "[Flow] Failed to restore focus to editor after table dialog",
      error,
    );
  }
}

/** Inserts a table with a header row; `rows` includes the header. */
function insertTableOfSize(editor: Editor, size: TableSize): void {
  editor
    .chain()
    .focus()
    .insertTable({ rows: size.rows, cols: size.cols, withHeaderRow: true })
    .run();
}

/**
 * Show the Table Insert dialog
 */
export function showTableInsertDialog(editor: Editor): void {
  if (isOpen) return;
  isOpen = true;
  currentEditor = editor;

  const handle = DialogSystem.openForm({
    title: "Insert table",
    size: "sm",
    primary: "Insert table",
    fields: [
      {
        name: "cols",
        label: "Columns",
        type: "number",
        integer: true,
        min: MIN_COLS,
        max: MAX_COLS,
        value: String(DEFAULT_TABLE_SIZE.cols),
        hint: `${MIN_COLS} to ${MAX_COLS}`,
        required: true,
      },
      {
        name: "rows",
        label: "Rows",
        type: "number",
        integer: true,
        min: MIN_ROWS,
        max: MAX_ROWS,
        value: String(DEFAULT_TABLE_SIZE.rows),
        hint: `${MIN_ROWS} to ${MAX_ROWS}`,
        required: true,
      },
    ],
  });
  currentHandle = handle;

  void handle.result.then((values) => {
    const editorRef = currentEditor ?? editor;
    if (currentHandle === handle) {
      isOpen = false;
      currentHandle = null;
      currentEditor = null;
    }
    if (values) {
      insertTableOfSize(editorRef, {
        rows: Number(values.rows),
        cols: Number(values.cols),
      });
    } else {
      focusEditor(editorRef);
    }
  });
}

/**
 * Hide the Table Insert dialog
 */
export function hideTableInsertDialog(): void {
  if (!isOpen) return;
  isOpen = false;
  const editorRef = currentEditor;
  currentEditor = null;
  currentHandle?.close();
  currentHandle = null;
  focusEditor(editorRef);
}

/**
 * Check if Table Insert dialog is visible
 */
export function isTableInsertDialogVisible(): boolean {
  return isOpen;
}

// ── Grid-hover picker ──────────────────────────────────────────────────────

let picker: TablePickerHandle | null = null;

/**
 * Where the picker opens: the toolbar's Table trigger when it is on screen
 * (the command runs from its menu), otherwise under the caret.
 */
function pickerAnchor(editor: Editor): FloatAnchor {
  const trigger = document.querySelector<HTMLElement>(
    '[data-toolbar-item="table"]',
  );
  if (trigger?.isConnected && trigger.getClientRects().length > 0) {
    return trigger;
  }
  try {
    const caret = editor.view.coordsAtPos(editor.state.selection.head);
    return { x: caret.left, y: caret.bottom };
  } catch {
    return { x: 0, y: 0 };
  }
}

/** Opens the grid-hover table picker; "Custom size…" opens the dialog. */
export function showTablePicker(editor: Editor, anchor?: FloatAnchor): void {
  if (picker || isOpen) return;
  picker = openTablePicker({
    anchor: anchor ?? pickerAnchor(editor),
    onInsert: (size) => {
      picker = null;
      insertTableOfSize(editor, size);
    },
    onCustomSize: () => {
      picker = null;
      showTableInsertDialog(editor);
    },
    onCancel: () => {
      picker = null;
      focusEditor(editor);
    },
  });
  // The toolbar hands focus back to the editor before running the command,
  // and TipTap applies that focus on the next frame; take it back after.
  requestAnimationFrame(() => picker?.focus());
}

/** Closes the picker without inserting. */
export function hideTablePicker(): void {
  picker?.close();
  picker = null;
}

export function isTablePickerVisible(): boolean {
  return picker !== null;
}

import { showPanelsInsertDialog } from "./panelsInsert";

registerEditorCommand({
  id: "table.openDialog",
  run: (editor, args) => showTablePicker(editor, args?.anchor),
});

registerEditorCommand({
  id: "panels.openDialog",
  run: (editor) => showPanelsInsertDialog(editor),
});
