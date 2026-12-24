/**
 * @jest-environment jsdom
 */

import type { Editor } from "@tiptap/core";
import {
  hideTableInsertDialog,
  isTableInsertDialogVisible,
  showTableInsertDialog,
} from "../../../webview/features/tableInsert";
import {
  dialogTitle,
  expectEscapeCancelsBackdropInert,
  expectFlowFooter,
  openDialog,
  primaryButton,
  tick,
} from "../../helpers/flowDialogContract";

const createMockEditor = () => {
  const run = jest.fn();
  const insertTable = jest.fn(() => ({ run }));
  const chain = jest.fn(() => ({
    focus: jest.fn(() => ({
      insertTable,
      run: jest.fn(),
    })),
  }));

  // Partial mock of the TipTap editor
  return { editor: { chain } as unknown as Editor, insertTable, run };
};

const inputs = (): HTMLInputElement[] =>
  Array.from(document.querySelectorAll<HTMLInputElement>(".ui-dialog input"));

function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

afterEach(async () => {
  hideTableInsertDialog();
  await tick();
  document.body.innerHTML = "";
});

describe("tableInsert dialog", () => {
  it("uses the Flow footer: Cancel then one Insert table primary", () => {
    showTableInsertDialog(createMockEditor().editor);
    expect(dialogTitle()).toBe("Insert table");
    expectFlowFooter("Insert table");
  });

  it("defaults to 3 columns by 3 rows", () => {
    showTableInsertDialog(createMockEditor().editor);
    expect(inputs().map((i) => i.value)).toEqual(["3", "3"]);
  });

  it("inserts a table with a header row", async () => {
    const { editor, insertTable, run } = createMockEditor();
    showTableInsertDialog(editor);
    const [cols, rows] = inputs();
    type(cols, "5");
    type(rows, "7");
    primaryButton().click();
    await tick();

    expect(insertTable).toHaveBeenCalledWith({
      rows: 7,
      cols: 5,
      withHeaderRow: true,
    });
    expect(run).toHaveBeenCalled();
    expect(openDialog()).toBeNull();
    expect(isTableInsertDialogVisible()).toBe(false);
  });

  it("disables Insert table with a reason when a value is out of range", async () => {
    const { editor, insertTable } = createMockEditor();
    showTableInsertDialog(editor);
    const [cols] = inputs();
    type(cols, "15");

    expect(primaryButton().disabled).toBe(true);
    expect(document.querySelector(".ui-dialog-hint")?.textContent).toContain(
      "Enter a whole number between 1 and 10",
    );
    primaryButton().click();
    await tick();
    expect(insertTable).not.toHaveBeenCalled();
    expect(openDialog()).not.toBeNull();
  });

  it("rejects non-numeric input", () => {
    showTableInsertDialog(createMockEditor().editor);
    type(inputs()[0], "abc");
    expect(primaryButton().disabled).toBe(true);
  });

  it("Escape cancels without inserting; backdrop click does nothing", async () => {
    const { editor, insertTable } = createMockEditor();
    showTableInsertDialog(editor);
    await expectEscapeCancelsBackdropInert(() => openDialog() === null);
    expect(insertTable).not.toHaveBeenCalled();
    expect(isTableInsertDialogVisible()).toBe(false);
  });
});
