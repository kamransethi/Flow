/** @jest-environment jsdom */

/**
 * Spec 138 acceptance: the table context menu is one icon strip, then the
 * clipboard, Row/Column/Table submenus, link and "Clear cells" (AC1, 3, 4, 7,
 * 8, 11, 12, 13). Black box: only the rendered DOM and the document are read.
 */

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
const postMessage = jest.fn();
jest.mock("../../../webview/utils/vscodeApi", () => ({
  getVscodeApi: () => ({ postMessage }),
}));

import type { Editor } from "@tiptap/core";
import { CellSelection } from "@tiptap/pm/tables";
import { createTableContextMenu } from "../../../webview/features/tableContextMenu";
import {
  createTableEditor,
  cursorIn,
  entryText,
  openSubmenu,
  outline,
  rootItem,
  rootMenu,
  rowsOf,
  strip,
  stripButton,
  stripButtons,
  tableCount,
} from "./tableMenuHarness";

let editor: Editor;
let menu: ReturnType<typeof createTableContextMenu>;

function show(spell: Parameters<typeof menu.updateSpellContext>[0] = null) {
  menu.updateSpellContext(spell);
  menu.show(10, 10);
}

beforeEach(() => {
  postMessage.mockClear();
  editor = createTableEditor();
  menu = createTableContextMenu(editor);
});

afterEach(() => {
  menu.destroy();
  editor.destroy();
  document.body.innerHTML = "";
});

describe("icon strip (AC1, AC3, AC4)", () => {
  it("sits directly below Paste, between two separators: a labelled group of seven menuitem buttons", () => {
    cursorIn(editor, "B2");
    show();

    expect(rootMenu().firstElementChild).toBe(rootItem("Cut"));
    expect(outline().slice(0, 5)).toEqual([
      "Cut",
      "Copy",
      "Paste",
      "|",
      "strip",
    ]);
    expect(outline()[5]).toBe("|");
    expect(strip()!.getAttribute("role")).toBe("group");
    expect(stripButtons().map((b) => b.getAttribute("aria-label"))).toEqual([
      "Insert row above",
      "Insert row below",
      "Insert column left",
      "Insert column right",
      "Delete row",
      "Delete column",
      "Delete table",
    ]);
    for (const b of stripButtons()) expect(b.tagName).toBe("BUTTON");
  });

  it("separates the insert group from the delete group with a role=separator divider", () => {
    cursorIn(editor, "B2");
    show();

    const kids = Array.from(strip()!.children);
    const divider = kids.find((k) => k.getAttribute("role") === "separator")!;
    expect(divider).toBeDefined();
    const at = kids.indexOf(divider);
    const labelOf = (k: Element) => k.getAttribute("aria-label");
    expect(kids.slice(0, at).map(labelOf)).toEqual([
      "Insert row above",
      "Insert row below",
      "Insert column left",
      "Insert column right",
    ]);
    expect(kids.slice(at + 1).map(labelOf)).toEqual([
      "Delete row",
      "Delete column",
      "Delete table",
    ]);
  });

  it("gives every button its own icon", () => {
    cursorIn(editor, "B2");
    show();

    const icons = stripButtons().map((b) => {
      const icon = b.querySelector("svg, .codicon");
      expect(icon).not.toBeNull();
      return icon!.outerHTML;
    });
    expect(new Set(icons).size).toBe(7);
  });

  it("puts the delete buttons in the danger style and the inserts not", () => {
    cursorIn(editor, "B2");
    show();

    for (const l of ["Delete row", "Delete column", "Delete table"]) {
      expect(stripButton(l).className).toMatch(/danger/);
    }
    for (const l of ["Insert row above", "Insert column right"]) {
      expect(stripButton(l).className).not.toMatch(/danger/);
    }
  });

  it("renders Clear cells in the danger style too (design rule: every destructive action is red)", () => {
    cursorIn(editor, "B2");
    show();
    expect(rootItem("Clear cells").className).toMatch(/danger/);
  });

  it("tooltips start with the label, and delete buttons add Undo with the platform key", () => {
    cursorIn(editor, "B2");
    show();

    for (const b of stripButtons()) {
      const label = b.getAttribute("aria-label")!;
      expect(b.title.startsWith(label)).toBe(true);
    }
    for (const l of ["Delete row", "Delete column", "Delete table"]) {
      expect(stripButton(l).title).toMatch(/Undo with (⌘|Ctrl\+)Z/);
    }
    expect(stripButton("Insert row below").title).not.toMatch(/Undo/);
  });
});

describe("strip actions (AC2)", () => {
  it("Delete row removes the row in one click, with no dialog, and one undo restores it", () => {
    cursorIn(editor, "B2");
    show();

    stripButton("Delete row").click();

    expect(rowsOf(editor).map((r) => r[0])).toEqual(["H1", "C1"]);
    expect(document.querySelector('[role="dialog"], dialog')).toBeNull();
    editor.commands.undo();
    expect(rowsOf(editor).map((r) => r[0])).toEqual(["H1", "B1", "C1"]);
  });

  it("Delete column removes the cursor's column; Delete table removes the table", () => {
    cursorIn(editor, "B2");
    show();
    stripButton("Delete column").click();
    expect(rowsOf(editor)[1]).toEqual(["B1", "B3"]);

    cursorIn(editor, "B1");
    show();
    stripButton("Delete table").click();
    expect(tableCount(editor)).toBe(0);
    editor.commands.undo();
    expect(tableCount(editor)).toBe(1);
  });

  it("insert buttons add a row or column on the matching side and close the menu", () => {
    cursorIn(editor, "B2");
    show();
    stripButton("Insert row below").click();
    expect(rowsOf(editor)).toHaveLength(4);
    expect(rowsOf(editor)[2]).toEqual(["", "", ""]);
    expect(document.querySelector('[role="menu"]')).toBeNull();

    cursorIn(editor, "B2");
    show();
    stripButton("Insert column left").click();
    // The cursor is in B2 (second column), so "left" is between B1 and B2.
    expect(rowsOf(editor)[1]).toEqual(["B1", "", "B2", "B3"]);
  });
});

describe("menu order (AC7)", () => {
  it("is Cut, Copy, Paste, separator, strip, separator, Row, Column, Table, separator, Insert link, separator, Clear cells", () => {
    cursorIn(editor, "B2");
    show();

    expect(outline()).toEqual([
      "Cut",
      "Copy",
      "Paste",
      "|",
      "strip",
      "|",
      "Row",
      "Column",
      "Table",
      "|",
      "Insert link",
      "|",
      "Clear cells",
    ]);
  });

  it("has no bare Delete entry", () => {
    cursorIn(editor, "B2");
    show();
    expect(outline()).not.toContain("Delete");
  });
});

describe("submenus (AC8)", () => {
  it("Row holds exactly Move row up and Move row down", () => {
    cursorIn(editor, "B2");
    show();
    expect(openSubmenu("Row").map(entryText)).toEqual([
      "Move row up",
      "Move row down",
    ]);
  });

  it("Column holds the two moves then Align left/centre/right as radios", () => {
    cursorIn(editor, "B2");
    show();
    const items = openSubmenu("Column");
    expect(items.map(entryText)).toEqual([
      "Move column left",
      "Move column right",
      "Align left",
      "Align centre",
      "Align right",
    ]);
    for (const el of items.slice(2)) {
      expect(el.getAttribute("role")).toBe("menuitemradio");
    }
    for (const el of items) expect(entryText(el)).not.toMatch(/Insert|Delete/);
  });

  it("Column marks the current alignment as checked", () => {
    cursorIn(editor, "B2");
    show();
    openSubmenu("Column")
      .find((e) => entryText(e) === "Align centre")!
      .click();

    cursorIn(editor, "B2");
    show();
    const radios = openSubmenu("Column").slice(2);
    expect(radios.map((r) => r.getAttribute("aria-checked"))).toEqual([
      "false",
      "true",
      "false",
    ]);
  });

  it("Table holds Sort A to Z, Sort Z to A, Header row (checkbox), Export as CSV and Convert to panel", () => {
    cursorIn(editor, "B2");
    show();
    const items = openSubmenu("Table");
    expect(items.map(entryText)).toEqual([
      expect.stringMatching(/^Sort A\s?→\s?Z$/),
      expect.stringMatching(/^Sort Z\s?→\s?A$/),
      "Header row",
      "Export as CSV…",
      "Convert to panel",
    ]);
    expect(items[2].getAttribute("role")).toBe("menuitemcheckbox");
    expect(items[2].getAttribute("aria-checked")).toBe("true");
    for (const el of items) expect(entryText(el)).not.toMatch(/Insert|Delete/);
  });

  it("Header row is unchecked after toggling it off, and the document follows", () => {
    cursorIn(editor, "B2");
    show();
    openSubmenu("Table")
      .find((e) => entryText(e) === "Header row")!
      .click();
    expect(editor.state.doc.firstChild!.firstChild!.firstChild!.type.name).toBe(
      "tableCell",
    );

    cursorIn(editor, "B2");
    show();
    const header = openSubmenu("Table").find(
      (e) => entryText(e) === "Header row",
    )!;
    expect(header.getAttribute("aria-checked")).toBe("false");
  });
});

describe("spelling suggestions (AC11)", () => {
  const spell = { word: "teh", from: 0, to: 0, suggestions: ["the", "tea"] };

  it("come first, before Cut, when a flagged word is under the pointer", () => {
    cursorIn(editor, "B2");
    show(spell);

    const out = outline();
    expect(out[0]).toBe("the");
    expect(out[1]).toBe("tea");
    expect(out.indexOf("the")).toBeLessThan(out.indexOf("Cut"));
    expect(out.indexOf("Cut")).toBeLessThan(out.indexOf("strip"));
  });

  it("are absent without a flagged word", () => {
    cursorIn(editor, "B2");
    show(null);
    expect(outline()[0]).toBe("Cut");
    expect(outline()).not.toContain("Ignore all");
  });
});

describe("Clear cells (AC12)", () => {
  it("is disabled with the reason when no cells are selected, and does nothing", () => {
    cursorIn(editor, "B2");
    show();

    const clear = rootItem("Clear cells");
    expect(clear.getAttribute("aria-disabled")).toBe("true");
    expect(clear.textContent).toContain("Select cells to clear them");
    clear.click();
    expect(rowsOf(editor)[1]).toEqual(["B1", "B2", "B3"]);
  });

  it("clears the selected cells and keeps the table shape", () => {
    cursorIn(editor, "B1");
    const from = editor.state.selection.$from;
    const cellStart = (pos: number) => editor.state.doc.resolve(pos).before(-1);
    cursorIn(editor, "B2");
    const b2 = editor.state.selection.$from;
    editor.view.dispatch(
      editor.state.tr.setSelection(
        new CellSelection(
          editor.state.doc.resolve(cellStart(from.pos)),
          editor.state.doc.resolve(cellStart(b2.pos)),
        ),
      ),
    );
    show();

    const clear = rootItem("Clear cells");
    expect(clear.getAttribute("aria-disabled")).not.toBe("true");
    clear.click();

    expect(rowsOf(editor)[1]).toEqual(["", "", "B3"]);
    expect(rowsOf(editor)).toHaveLength(3);
  });
});

describe("disabled entries stay visible and say why (AC13)", () => {
  it("Move row up on the first body row is focusable, aria-disabled, shows a reason and does not run", () => {
    cursorIn(editor, "B2");
    show();

    const up = openSubmenu("Row").find((e) => entryText(e) === "Move row up")!;
    expect(up.getAttribute("aria-disabled")).toBe("true");
    expect(up.hasAttribute("disabled")).toBe(false);
    expect(up.tabIndex).toBeGreaterThanOrEqual(-1);
    expect(up.textContent!.length).toBeGreaterThan("Move row up".length);

    const before = JSON.stringify(rowsOf(editor));
    up.click();
    up.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
    expect(JSON.stringify(rowsOf(editor))).toBe(before);
    expect(postMessage).not.toHaveBeenCalled();
  });

  it("Move column left in the first column is disabled with a reason", () => {
    cursorIn(editor, "B1");
    show();

    const left = openSubmenu("Column").find(
      (e) => entryText(e) === "Move column left",
    )!;
    expect(left.getAttribute("aria-disabled")).toBe("true");
    expect(left.textContent!.length).toBeGreaterThan("Move column left".length);
    left.click();
    expect(rowsOf(editor)[0]).toEqual(["H1", "H2", "H3"]);
    expect(postMessage).not.toHaveBeenCalled();
  });
});
