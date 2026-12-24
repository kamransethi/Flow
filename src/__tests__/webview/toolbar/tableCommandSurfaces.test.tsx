/** @jest-environment jsdom */

/**
 * Spec 138 (AC15): the toolbar Table menu, the selection bar and the context
 * menu render the same label and icon for the same table command, and Sort
 * A to Z / Z to A sit under Table in all three.
 */

import { act } from "react";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from "@tiptap/extension-table";
import { createFormattingToolbar } from "../../../webview/BubbleMenuView";
import {
  commandIcon,
  commandLabel,
} from "../../../webview/core/editorCommands";
import type { EditorCommandId } from "../../../webview/core/editorCommands";
import { tableBarGroups } from "../../../webview/toolbar/selectionBarItems";
import { resolveDynamic } from "../../../webview/toolbar/toolbarTypes";
import { createTableContextMenu } from "../../../webview/features/tableContextMenu";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock("../../../webview/core/blockMenu", () => ({
  openBlockMenu: jest.fn(),
}));
jest.mock("../../../webview/features/aiPromptsLoader", () => ({
  getCachedAiPrompts: () => [],
}));
jest.mock("../../../webview/extensions/spellCheck", () => ({
  triggerImmediateSpellCheck: jest.fn(),
}));

const SORT_IDS = ["table.sortAscending", "table.sortDescending"] as const;
const cid = (s: string) => s as EditorCommandId;

let editor: Editor;
let toolbar: HTMLElement;

beforeEach(() => {
  document.body.innerHTML = "";
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [StarterKit, Table, TableRow, TableHeader, TableCell],
    content:
      "<table><tr><th><p>A</p></th><th><p>B</p></th></tr><tr><td><p>1</p></td><td><p>2</p></td></tr></table>",
  });
  act(() => {
    editor.commands.setTextSelection(4);
    toolbar = createFormattingToolbar(editor);
    document.body.appendChild(toolbar);
  });
});

afterEach(() => {
  act(() => editor.destroy());
});

/** Menu text grouped under the `.ui-menu-label` headings of the toolbar menu. */
function toolbarMenuSections(): Record<string, string[]> {
  act(() =>
    toolbar
      .querySelector<HTMLButtonElement>('[data-toolbar-item="table"]')!
      .click(),
  );
  const out: Record<string, string[]> = {};
  let current = "";
  for (const el of Array.from(document.querySelectorAll('[role="menu"] > *'))) {
    if (el.classList.contains("ui-menu-label")) {
      current = el.textContent ?? "";
      out[current] = [];
    } else if (current && el.classList.contains("ui-menu-item")) {
      out[current].push(el.querySelector(".ui-menu-text")?.textContent ?? "");
    }
  }
  return out;
}

describe("Sort lives under Table on every surface", () => {
  it("toolbar Table menu: Sort is under the Table heading, not Column", () => {
    const sections = toolbarMenuSections();
    for (const id of SORT_IDS) {
      expect(sections["Table"]).toContain(commandLabel(cid(id)));
      expect(sections["Column"] ?? []).not.toContain(commandLabel(cid(id)));
    }
  });

  it("selection bar: Sort is not a top-level button; it is reachable under a Table entry", () => {
    const items = tableBarGroups(editor).flatMap((g) => g.items);
    const topLevelLabels = items.map((i) => resolveDynamic(i.label));
    for (const id of SORT_IDS) {
      expect(topLevelLabels).not.toContain(commandLabel(cid(id)));
    }
    const tableItem = items.find((i) => resolveDynamic(i.label) === "Table");
    expect(tableItem).toBeDefined();
    const nested =
      "actions" in tableItem!
        ? resolveDynamic(tableItem.actions).map((a) => resolveDynamic(a.label))
        : "entries" in tableItem!
          ? resolveDynamic(tableItem.entries).map((e) =>
              "label" in e ? e.label : "",
            )
          : [];
    for (const id of SORT_IDS) expect(nested).toContain(commandLabel(cid(id)));
  });

  it("context menu: Sort is inside Table", () => {
    const menu = createTableContextMenu(editor);
    menu.show(10, 10);
    const trigger = Array.from(
      document.querySelectorAll<HTMLElement>('[role="menu"] > .ui-menu-item'),
    ).find((e) => e.textContent?.startsWith("Table"))!;
    trigger.click();
    const subs = document.querySelectorAll('[role="menu"]');
    const text = Array.from(
      subs[subs.length - 1].querySelectorAll(".ui-menu-text"),
    ).map((e) => e.textContent);
    for (const id of SORT_IDS) expect(text).toContain(commandLabel(cid(id)));
    menu.destroy();
  });
});

describe("one label and icon per command id", () => {
  it("selection bar Row and Column actions carry the registry label and icon", () => {
    const items = tableBarGroups(editor).flatMap((g) => g.items);
    const expected = ["row.moveUp", "row.delete", "column.moveLeft"];
    const seen = new Map<string, { label: string; icon?: string }>();
    for (const item of items) {
      if ("actions" in item) {
        for (const a of resolveDynamic(item.actions)) {
          seen.set(a.id, { label: resolveDynamic(a.label), icon: a.icon });
        }
      }
    }
    for (const id of expected) {
      const got = seen.get(id);
      expect(got).toBeDefined();
      expect(got!.icon).toBe(commandIcon(cid(id)));
    }
  });

  it("toolbar Table menu shows the registry label for each row, column and table action", () => {
    const sections = toolbarMenuSections();
    const all = Object.values(sections).flat();
    for (const id of [
      "row.insertAbove",
      "row.delete",
      "column.insertLeft",
      "column.delete",
      "table.exportCsv",
      "table.delete",
    ]) {
      expect(all).toContain(commandLabel(cid(id)));
    }
  });
});
