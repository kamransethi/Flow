/** @jest-environment jsdom */

/**
 * Spec 138 acceptance: the table actions are EditorCommands (AC14) with
 * `isEnabled` plus a disabled reason (AC13), and their effect on the document
 * and its Markdown output (AC2, AC9, AC10, AC18). Black box through the
 * registry: `getEditorCommand(id)` and `runEditorCommand(id, editor)`.
 */

jest.mock("@tiptap/suggestion", () => ({ Suggestion: jest.fn(() => ({})) }));
jest.mock("../../../webview/features/aiRefineUI", () => ({
  requestAiRefine: jest.fn(),
  showCustomRefineInput: jest.fn(),
}));
jest.mock("../../../webview/features/aiPromptsLoader", () => ({
  getCachedAiPrompts: jest.fn(() => []),
}));
jest.mock("../../../webview/extensions/spellCheck", () => ({
  triggerImmediateSpellCheck: jest.fn(),
}));

import type { Editor } from "@tiptap/core";
import {
  getEditorCommand,
  listEditorCommands,
  runEditorCommand,
  type EditorCommandId,
} from "../../../webview/core/editorCommands";
import "../../../webview/features/tableInsert";
import "../../../webview/core/builtinCommands";
import "../../../webview/features/tableContextMenu";
import {
  createTableEditor,
  cursorIn,
  rowsOf,
  tableCount,
} from "./tableMenuHarness";

const TABLE_ACTION_IDS = [
  "row.insertAbove",
  "row.insertBelow",
  "row.moveUp",
  "row.moveDown",
  "row.delete",
  "column.insertLeft",
  "column.insertRight",
  "column.moveLeft",
  "column.moveRight",
  "column.delete",
  "table.sortAscending",
  "table.sortDescending",
  "table.exportCsv",
  "table.toPanels",
  "table.toTable",
  "table.delete",
] as const;

const id = (s: string) => s as EditorCommandId;
const idByLabel = (label: string): EditorCommandId =>
  id(
    listEditorCommands().find((m) => m.label === label)?.id ??
      `missing:${label}`,
  );

let editor: Editor;
beforeEach(() => {
  editor = createTableEditor();
});
afterEach(() => {
  editor.destroy();
  document.body.innerHTML = "";
});

describe("the 16 table actions are registry commands (AC14)", () => {
  it.each(TABLE_ACTION_IDS)(
    "%s is registered with a label, an icon, isEnabled and a disabled reason",
    (cmd) => {
      const c = getEditorCommand(id(cmd));
      expect(c).toBeDefined();
      expect(c!.label.length).toBeGreaterThan(0);
      expect(c!.icon.length).toBeGreaterThan(0);
      expect(typeof c!.isEnabled).toBe("function");
      expect((c!.disabledReason ?? "").length).toBeGreaterThan(0);
    },
  );

  it("registers Align left, centre and right and a Header row command in the same registry", () => {
    const labels = listEditorCommands().map((m) => m.label);
    expect(labels).toEqual(
      expect.arrayContaining([
        "Align left",
        "Align centre",
        "Align right",
        "Header row",
      ]),
    );
  });

  it("gives the four insert commands four different icons", () => {
    const icons = [
      "row.insertAbove",
      "row.insertBelow",
      "column.insertLeft",
      "column.insertRight",
    ].map((c) => getEditorCommand(id(c))?.icon);
    expect(icons.every((i) => typeof i === "string")).toBe(true);
    expect(new Set(icons).size).toBe(4);
  });
});

describe("isEnabled follows the selection (AC13)", () => {
  const enabled = (cmd: string) =>
    getEditorCommand(id(cmd))!.isEnabled!(editor);

  it("is false for every table action outside a table", () => {
    editor.commands.setContent("<p>plain</p>");
    for (const cmd of TABLE_ACTION_IDS.filter((c) => c !== "table.toTable")) {
      expect(enabled(cmd)).toBe(false);
    }
  });

  it("disables Move row up on the first body row and Move row down on the last", () => {
    cursorIn(editor, "B2");
    expect(enabled("row.moveUp")).toBe(false);
    expect(enabled("row.moveDown")).toBe(true);
    cursorIn(editor, "C2");
    expect(enabled("row.moveUp")).toBe(true);
    expect(enabled("row.moveDown")).toBe(false);
  });

  it("disables Move column left in the first column and right in the last", () => {
    cursorIn(editor, "B1");
    expect(enabled("column.moveLeft")).toBe(false);
    expect(enabled("column.moveRight")).toBe(true);
    cursorIn(editor, "B3");
    expect(enabled("column.moveLeft")).toBe(true);
    expect(enabled("column.moveRight")).toBe(false);
  });

  it("keeps Insert row above enabled on the header row (spec 135 supersedes the mockup)", () => {
    cursorIn(editor, "H2");
    expect(enabled("row.insertAbove")).toBe(true);
  });
});

describe("running the commands changes the document (AC2, AC18)", () => {
  it("row.delete, column.delete and table.delete remove and one undo restores", () => {
    cursorIn(editor, "B2");
    runEditorCommand(id("row.delete"), editor);
    expect(rowsOf(editor)).toHaveLength(2);
    editor.commands.undo();
    expect(rowsOf(editor)).toHaveLength(3);

    cursorIn(editor, "B2");
    runEditorCommand(id("column.delete"), editor);
    expect(rowsOf(editor)[0]).toEqual(["H1", "H3"]);
    editor.commands.undo();

    cursorIn(editor, "B2");
    runEditorCommand(id("table.delete"), editor);
    expect(tableCount(editor)).toBe(0);
    editor.commands.undo();
    expect(tableCount(editor)).toBe(1);
  });

  it("row.moveDown swaps the row with the one below", () => {
    cursorIn(editor, "B2");
    runEditorCommand(id("row.moveDown"), editor);
    expect(rowsOf(editor).map((r) => r[0])).toEqual(["H1", "C1", "B1"]);
  });

  it("row.insertAbove on the header row inserts below the header, header stays first", () => {
    cursorIn(editor, "H2");
    runEditorCommand(id("row.insertAbove"), editor);
    const rows = rowsOf(editor);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toEqual(["H1", "H2", "H3"]);
    expect(rows[1]).toEqual(["", "", ""]);
    expect(editor.state.doc.firstChild!.firstChild!.firstChild!.type.name).toBe(
      "tableHeader",
    );
  });
});

describe("Align and Header row reach the Markdown output (AC9, AC10)", () => {
  it.each([
    ["Align left", /^\s*:-+\s*$/],
    ["Align centre", /^\s*:-+:\s*$/],
    ["Align right", /^\s*-+:\s*$/],
  ])("%s writes the column alignment to the separator row", (label, re) => {
    cursorIn(editor, "B2");
    runEditorCommand(idByLabel(label), editor);
    const separator = editor
      .getMarkdown()
      .split("\n")
      .find((l) => /^\|\s*:?-+:?\s*\|/.test(l))!;
    const cells = separator.split("|").slice(1, -1);
    expect(cells[1]).toMatch(re);
    // The other columns stay unaligned.
    expect(cells[0]).not.toMatch(/:/);
    expect(cells[2]).not.toMatch(/:/);
  });

  it("Header row toggles the first row between header and body cells and reports it", () => {
    cursorIn(editor, "B2");
    const headerId = idByLabel("Header row");
    const cmd = getEditorCommand(headerId);
    expect(cmd?.isActive?.(editor)).toBe(true);

    runEditorCommand(headerId, editor);
    expect(editor.state.doc.firstChild!.firstChild!.firstChild!.type.name).toBe(
      "tableCell",
    );
    expect(cmd?.isActive?.(editor)).toBe(false);

    runEditorCommand(headerId, editor);
    expect(cmd?.isActive?.(editor)).toBe(true);
  });
});
