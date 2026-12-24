/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/** @jest-environment jsdom */
import type { JSONContent } from "@tiptap/core";
import { buildPanelsTestEditor } from "../../extensions/panels/testEditorHelper";
import {
  hidePanelsInsertDialog,
  showPanelsInsertDialog,
} from "../../../webview/features/panelsInsert";
import {
  dialogTitle,
  expectEscapeCancelsBackdropInert,
  expectFlowFooter,
  openDialog,
  primaryButton,
  tick,
} from "../../helpers/flowDialogContract";

const inputs = (): HTMLInputElement[] =>
  Array.from(document.querySelectorAll<HTMLInputElement>(".ui-dialog input"));

function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("showPanelsInsertDialog", () => {
  let element: HTMLDivElement;
  let editor: ReturnType<typeof buildPanelsTestEditor>;

  beforeEach(() => {
    element = document.createElement("div");
    document.body.appendChild(element);
    editor = buildPanelsTestEditor(["panelsCommands"], { element });
  });

  afterEach(async () => {
    hidePanelsInsertDialog();
    await tick();
    editor.destroy();
    element.remove();
    document.body.innerHTML = "";
  });

  it("inserts a panels table with the chosen row/column count", async () => {
    showPanelsInsertDialog(editor);
    const [cols, rows] = inputs();
    type(rows, "2");
    type(cols, "4");
    primaryButton().click();
    await tick();

    const docJson: JSONContent = editor.getJSON();
    const table = docJson.content?.[0];
    expect(table?.type).toBe("table");
    expect(table?.attrs?.displayMode).toBe("panels");
    expect(table?.content).toHaveLength(2);
    expect(table?.content?.[0].content).toHaveLength(4);
  });

  it("uses the Flow footer with a single Insert panel primary", () => {
    showPanelsInsertDialog(editor);
    expect(dialogTitle()).toBe("Insert panel");
    expectFlowFooter("Insert panel");
  });

  it("blocks out-of-range values with a visible reason", () => {
    showPanelsInsertDialog(editor);
    type(inputs()[0], "1");
    expect(primaryButton().disabled).toBe(true);
    expect(document.querySelector(".ui-dialog-hint")?.textContent).toContain(
      "Enter a whole number between 2 and 8",
    );
  });

  it("Escape cancels; backdrop click does nothing", async () => {
    showPanelsInsertDialog(editor);
    await expectEscapeCancelsBackdropInert(() => openDialog() === null);
    expect(editor.getJSON().content?.[0]?.type).not.toBe("table");
  });
});
