/** @jest-environment jsdom */

import { act } from "react";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from "@tiptap/extension-table";
import { commandLabel } from "../../../webview/core/editorCommands";
import { createFormattingToolbar } from "../../../webview/BubbleMenuView";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock("../../../webview/core/blockMenu", () => ({
  openBlockMenu: jest.fn(),
}));
jest.mock("../../../webview/features/aiPromptsLoader", () => ({
  getCachedAiPrompts: () => [],
}));
jest.mock("../../../webview/features/contextMenuSections", () => ({
  askAiEntry: () => ({ type: "submenu", label: "Ask AI", items: [] }),
}));

let editor: Editor;
let toolbar: HTMLElement;

function mount(content: string): void {
  document.body.innerHTML = "";
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [StarterKit, Table, TableRow, TableHeader, TableCell],
    content,
  });
  act(() => {
    toolbar = createFormattingToolbar(editor);
    document.body.appendChild(toolbar);
  });
}

const tableButton = (): HTMLButtonElement =>
  toolbar.querySelector<HTMLButtonElement>('[data-toolbar-item="table"]')!;

const menuItems = (): string[] =>
  Array.from(document.querySelectorAll('[role="menu"] .ui-menu-text')).map(
    (el) => el.textContent ?? "",
  );

afterEach(() => {
  act(() => editor.destroy());
});

describe("Table menu", () => {
  it("offers only Insert table outside a table (Panels is in the block menu)", () => {
    mount("<p>Plain</p>");
    act(() => tableButton().click());
    expect(menuItems()).toEqual([commandLabel("table.openDialog")]);
  });

  it("switches to row, column and table actions inside a table", () => {
    mount(
      "<table><tr><th><p>A</p></th><th><p>B</p></th></tr><tr><td><p>1</p></td><td><p>2</p></td></tr></table>",
    );
    act(() => {
      editor.commands.setTextSelection(4);
    });
    expect(tableButton().className).toContain("ui-icon-button-pressed");
    act(() => tableButton().click());
    const labels = Array.from(
      document.querySelectorAll('[role="menu"] .ui-menu-label'),
    ).map((el) => el.textContent);
    expect(labels).toEqual(["Row", "Column", "Table"]);
    expect(menuItems().length).toBeGreaterThan(6);
  });

  it("runs a row action on the table", () => {
    mount(
      "<table><tr><th><p>A</p></th></tr><tr><td><p>1</p></td></tr></table>",
    );
    act(() => {
      editor.commands.setTextSelection(4);
    });
    act(() => tableButton().click());
    const rows = () => editor.state.doc.firstChild!.childCount;
    expect(rows()).toBe(2);
    const del = Array.from(
      document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ).find((el) => /delete.*row/i.test(el.textContent ?? ""))!;
    act(() => del.click());
    expect(rows()).toBe(1);
  });
});
