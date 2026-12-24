/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * @file panelsInsert.ts - Panels grid insertion dialog UI
 * @description Provides a modal dialog for inserting a panels grid with customizable rows and columns.
 */

import type { Editor } from "@tiptap/core";
import { DialogSystem } from "../core/dialogSystem";
import type { DialogFormHandle } from "../core/dialogForm";

/**
 * Panels Insert Dialog state
 */
let currentEditor: Editor | null = null;
let isOpen = false;
let currentHandle: DialogFormHandle | null = null;

// Bounds for panels grid dimensions
const MIN_COLS = 2;
const MAX_COLS = 8;
const MIN_ROWS = 1;
const MAX_ROWS = 10;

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
      "[Flow] Failed to restore focus to editor after panels dialog",
      error,
    );
  }
}

/**
 * Show the Panels Insert dialog
 */
export function showPanelsInsertDialog(editor: Editor): void {
  if (isOpen) return;
  isOpen = true;
  currentEditor = editor;

  const handle = DialogSystem.openForm({
    title: "Insert panel",
    size: "sm",
    primary: "Insert panel",
    fields: [
      {
        name: "cols",
        label: "Columns",
        type: "number",
        integer: true,
        min: MIN_COLS,
        max: MAX_COLS,
        value: "3",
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
        value: "1",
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
      editorRef
        .chain()
        .focus()
        .insertPanelsTable(Number(values.rows), Number(values.cols))
        .run();
    } else {
      focusEditor(editorRef);
    }
  });
}

/**
 * Hide the Panels Insert dialog
 */
export function hidePanelsInsertDialog(): void {
  if (!isOpen) return;
  isOpen = false;
  const editorRef = currentEditor;
  currentEditor = null;
  currentHandle?.close();
  currentHandle = null;
  focusEditor(editorRef);
}

/**
 * Check if Panels Insert dialog is visible
 */
export function isPanelsInsertDialogVisible(): boolean {
  return isOpen;
}

// No standalone toolbar button — "Insert panel (advanced)" lives inside the
// Table dropdown instead (see tableInsert.ts), next to "Insert table". A
// panel is a table (`displayMode: "panels"`), so it belongs in the Table
// menu, not as its own top-level toolbar entry.
