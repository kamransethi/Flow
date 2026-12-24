/** @jest-environment jsdom */

/**
 * "Insert table" from the toolbar opens the grid-hover picker (spec 127 L7);
 * "Custom size…" falls back to the dialog, and a table from the picker
 * serialises exactly like one from the dialog.
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { Table, TableKit } from "@tiptap/extension-table";
import { renderTableToMarkdownWithBreaks } from "../../../webview/utils/tableMarkdownSerializer";
import {
  hideTablePicker,
  hideTableInsertDialog,
  isTablePickerVisible,
  isTableInsertDialogVisible,
  showTablePicker,
} from "../../../webview/features/tableInsert";
import { runEditorCommand } from "../../../webview/core/editorCommands";
import {
  openDialog,
  primaryButton,
  tick,
} from "../../helpers/flowDialogContract";
import { installDialogPolyfill } from "../../helpers/dialogPolyfill";

installDialogPolyfill();

// ProseMirror measures the caret with Range geometry when focus scrolls the
// selection into view, and jsdom does not implement it.
beforeAll(() => {
  const empty = {
    length: 0,
    item: () => null,
    [Symbol.iterator]: [][Symbol.iterator],
  };
  Range.prototype.getClientRects = () => empty as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
});

function makeEditor(): Editor {
  const element = document.body.appendChild(document.createElement("div"));
  return new Editor({
    element,
    extensions: [
      StarterKit,
      Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
      Table.extend({
        renderMarkdown(node, h) {
          return renderTableToMarkdownWithBreaks(node, h);
        },
      }).configure({ resizable: false }),
      TableKit.configure({ table: false }),
    ],
    content: "<p>Before</p>",
  });
}

const cell = (row: number, col: number) =>
  document.querySelector<HTMLElement>(
    `.ui-table-picker-cell[data-row="${row}"][data-col="${col}"]`,
  )!;

function tableShape(editor: Editor) {
  let shape: { rows: number; cols: number; headerCells: number } | null = null;
  editor.state.doc.descendants((node) => {
    if (shape || node.type.name !== "table") return !shape;
    const first = node.firstChild!;
    let headerCells = 0;
    first.forEach((c) => {
      if (c.type.name === "tableHeader") headerCells++;
    });
    shape = { rows: node.childCount, cols: first.childCount, headerCells };
    return false;
  });
  return shape;
}

let editor: Editor;

beforeEach(() => {
  document.body.innerHTML = "";
  editor = makeEditor();
});

afterEach(async () => {
  hideTablePicker();
  hideTableInsertDialog();
  await tick();
  editor.destroy();
});

describe("table picker wiring", () => {
  it("table.openDialog opens the picker, not the dialog", () => {
    runEditorCommand("table.openDialog", editor);
    expect(isTablePickerVisible()).toBe(true);
    expect(document.querySelector(".ui-table-picker")).not.toBeNull();
    expect(openDialog()).toBeNull();
  });

  it("anchors to the toolbar Table trigger when it is on screen", () => {
    const trigger = document.body.appendChild(document.createElement("button"));
    trigger.dataset.toolbarItem = "table";
    trigger.getClientRects = () =>
      [{ width: 28, height: 28 }] as unknown as DOMRectList;
    runEditorCommand("table.openDialog", editor);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
  });

  it("inserts the hovered size with a header row", () => {
    showTablePicker(editor);
    cell(4, 2).dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    cell(4, 2).click();
    expect(tableShape(editor)).toEqual({ rows: 4, cols: 2, headerCells: 2 });
    expect(isTablePickerVisible()).toBe(false);
  });

  it("Enter straight away inserts the 3 × 3 default", () => {
    showTablePicker(editor);
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
    expect(tableShape(editor)).toEqual({ rows: 3, cols: 3, headerCells: 3 });
  });

  it("Escape closes without inserting", () => {
    showTablePicker(editor);
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    expect(isTablePickerVisible()).toBe(false);
    expect(tableShape(editor)).toBeNull();
  });

  it("Custom size… opens the existing dialog", () => {
    showTablePicker(editor);
    document
      .querySelector<HTMLButtonElement>(".ui-table-picker-custom")!
      .click();
    expect(isTablePickerVisible()).toBe(false);
    expect(isTableInsertDialogVisible()).toBe(true);
    expect(openDialog()).not.toBeNull();
  });

  it("table.insertDefault still inserts 3 × 3 directly", () => {
    runEditorCommand("table.insertDefault", editor);
    expect(isTablePickerVisible()).toBe(false);
    expect(tableShape(editor)).toEqual({ rows: 3, cols: 3, headerCells: 3 });
  });

  it("a picker table serialises exactly like a dialog table", async () => {
    editor.commands.focus("end");
    showTablePicker(editor);
    cell(2, 4).click();
    const fromPicker = editor.getMarkdown();

    editor.commands.setContent("<p>Before</p>");
    editor.commands.focus("end");
    showTablePicker(editor);
    document
      .querySelector<HTMLButtonElement>(".ui-table-picker-custom")!
      .click();
    const inputs = Array.from(
      document.querySelectorAll<HTMLInputElement>(".ui-dialog input"),
    );
    const set = (input: HTMLInputElement, value: string) => {
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    };
    set(inputs[0], "4");
    set(inputs[1], "2");
    primaryButton().click();
    await tick();
    const fromDialog = editor.getMarkdown();

    expect(fromPicker).toContain("|");
    expect(fromPicker).toBe(fromDialog);
  });
});
