/**
 * @jest-environment jsdom
 *
 * The block menu (insert catalogue and block handle options) against a real
 * TipTap editor.
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { setAiState } from "../../webview/core/aiState";
import {
  isBlockMenuOpen,
  openBlockMenu,
  runBlockMenuCommand,
  type BlockMenuHandle,
} from "../../webview/core/blockMenu";
import {
  buildCatalogue,
  flattenCatalogue,
} from "../../webview/core/blockMenuModel";

let editor: Editor;
let anchor: HTMLButtonElement;
let handle: BlockMenuHandle | null = null;

function createEditor(html: string): Editor {
  return new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [StarterKit],
    content: html,
  });
}

function open(
  surface: "blockMenu" | "blockHandle",
  extra: Partial<Parameters<typeof openBlockMenu>[0]> = {},
): BlockMenuHandle {
  handle = openBlockMenu({ editor, anchor, surface, ...extra });
  return handle;
}

const input = () =>
  document.querySelector<HTMLInputElement>(".ui-block-menu-input")!;
const rows = () =>
  Array.from(document.querySelectorAll<HTMLElement>(".ui-block-menu-item"));
const selectedLabel = () =>
  document.querySelector(
    '.ui-block-menu-item[aria-selected="true"] .ui-block-menu-label',
  )?.textContent;

function type(value: string): void {
  const el = input();
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

function key(k: string, target: Element = input()): void {
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }),
  );
}

const menuItems = () =>
  Array.from(document.querySelectorAll<HTMLElement>(".ui-menu-item"));
const labelOf = (el: HTMLElement) =>
  el.querySelector(".ui-menu-text")?.textContent;
const menuLabels = () => menuItems().map(labelOf);

// ProseMirror measures the caret with Range geometry when a command scrolls
// the selection into view, and jsdom does not implement it.
beforeAll(() => {
  const empty = {
    length: 0,
    item: () => null,
    [Symbol.iterator]: [][Symbol.iterator],
  };
  Range.prototype.getClientRects = () => empty as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
});

beforeEach(() => {
  anchor = document.body.appendChild(document.createElement("button"));
  editor = createEditor("<p>One</p><h2>Two</h2><p>Three</p>");
});

afterEach(() => {
  handle?.close();
  handle = null;
  editor.destroy();
  document.body.innerHTML = "";
});

describe("openBlockMenu: insert catalogue", () => {
  it("gives a point-anchored menu the editor's content theme scope", () => {
    document.documentElement.setAttribute("data-theme", "dark");
    document.documentElement.setAttribute("data-theme-preset", "flow");
    const paper = document.createElement("div");
    paper.setAttribute("data-theme", "light");
    paper.setAttribute("data-theme-preset", "nordic-paper");
    document.body.appendChild(paper);
    const localEditor = new Editor({
      element: paper.appendChild(document.createElement("div")),
      extensions: [StarterKit],
      content: "<p>One</p>",
    });
    try {
      const rect = new DOMRect(10, 10, 0, 20);
      const catalogue = openBlockMenu({
        editor: localEditor,
        anchor: rect,
        surface: "blockMenu",
      });
      const insertMenu = document.querySelector<HTMLElement>(".ui-block-menu")!;
      expect(insertMenu.getAttribute("data-theme")).toBe("light");
      expect(insertMenu.getAttribute("data-theme-preset")).toBe("nordic-paper");
      catalogue.close();

      const blockHandle = openBlockMenu({
        editor: localEditor,
        anchor: rect,
        surface: "blockHandle",
      });
      const handleMenu =
        document.querySelector<HTMLElement>(".ui-menu-floating")!;
      expect(handleMenu.getAttribute("data-theme")).toBe("light");
      blockHandle.close();
    } finally {
      localEditor.destroy();
      document.documentElement.removeAttribute("data-theme");
      document.documentElement.removeAttribute("data-theme-preset");
    }
  });

  it("lists the whole registry catalogue under group headings", () => {
    open("blockMenu");

    const expected = flattenCatalogue(buildCatalogue("blockMenu"));
    expect(rows().map((row) => row.dataset.id)).toEqual(
      expected.map((meta) => meta.id),
    );
    const headings = Array.from(
      document.querySelectorAll(".ui-block-menu-group"),
    ).map((el) => el.textContent);
    expect(headings.length).toBeGreaterThan(1);
    expect(isBlockMenuOpen()).toBe(true);
  });

  it("shows icon, label, description and shortcut on a row", () => {
    open("blockMenu");

    const row = rows().find((r) => r.dataset.id === "heading.set1")!;
    expect(
      row.querySelector(".ui-block-menu-icon svg, .ui-block-menu-icon i"),
    ).not.toBeNull();
    expect(row.querySelector(".ui-block-menu-label")?.textContent).toBe(
      "Heading 1",
    );
    expect(
      row.querySelector(".ui-block-menu-description")?.textContent,
    ).toBeTruthy();
    expect(
      row.querySelector(".ui-block-menu-shortcut")?.textContent,
    ).toBeTruthy();
  });

  it("puts the cursor in the search box and selects the first row", () => {
    open("blockMenu");

    expect(document.activeElement).toBe(input());
    expect(rows()[0].getAttribute("aria-selected")).toBe("true");
    expect(input().getAttribute("aria-activedescendant")).toBe(rows()[0].id);
  });

  it("filters and ranks as you type, highlighting the match", () => {
    open("blockMenu");

    type("tbl");
    expect(selectedLabel()).toBe("Insert table");
    expect(rows().length).toBeLessThan(10);
    expect(document.querySelector(".ui-block-menu-match")).not.toBeNull();
    expect(document.querySelectorAll(".ui-block-menu-group")).toHaveLength(0);

    type("mermaid");
    expect(rows().map((r) => r.dataset.id)).toEqual(["mermaid.flowchart"]);

    type("h2");
    expect(selectedLabel()).toBe("Heading 2");
  });

  it("shows the shared empty state when nothing matches", () => {
    open("blockMenu");

    type("zzzzqqq");

    expect(rows()).toHaveLength(0);
    expect(document.querySelector(".ui-empty-state")).not.toBeNull();
    key("Enter");
    expect(isBlockMenuOpen()).toBe(true);
  });

  it("moves with arrows, Home and End", () => {
    open("blockMenu");
    const all = flattenCatalogue(buildCatalogue("blockMenu"));

    key("ArrowDown");
    expect(selectedLabel()).toBe(all[1].label);
    key("End");
    expect(selectedLabel()).toBe(all[all.length - 1].label);
    key("Home");
    expect(selectedLabel()).toBe(all[0].label);
    key("ArrowUp");
    expect(selectedLabel()).toBe(all[all.length - 1].label);
  });

  it("runs the highlighted command on Enter and closes", () => {
    const onClose = jest.fn();
    open("blockMenu", { onClose });
    editor.commands.setTextSelection(2);

    type("h2");
    key("Enter");

    expect(editor.state.doc.child(0).type.name).toBe("heading");
    expect(editor.state.doc.child(0).attrs.level).toBe(2);
    expect(isBlockMenuOpen()).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".ui-block-menu")).toBeNull();
  });

  it("runs a clicked row", () => {
    open("blockMenu");
    editor.commands.setTextSelection(2);

    rows()
      .find((r) => r.dataset.id === "list.bullet")!
      .click();

    expect(editor.state.doc.child(0).type.name).toBe("bulletList");
  });

  it("closes on Escape without changing the document", () => {
    const before = editor.getJSON();
    const onClose = jest.fn();
    open("blockMenu", { onClose });

    key("Escape");

    expect(document.querySelector(".ui-block-menu")).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(editor.getJSON()).toEqual(before);
  });

  it("closes on an outside press but not on a press inside", () => {
    open("blockMenu");

    input().dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    expect(isBlockMenuOpen()).toBe(true);

    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    expect(isBlockMenuOpen()).toBe(false);
  });

  it("closes when opened again from the same anchor and replaces on another", () => {
    const onClose = jest.fn();
    open("blockMenu");
    open("blockMenu", { onClose });
    expect(isBlockMenuOpen()).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);

    const other = document.body.appendChild(document.createElement("button"));
    open("blockMenu");
    handle = openBlockMenu({ editor, anchor: other, surface: "blockMenu" });
    expect(document.querySelectorAll(".ui-block-menu")).toHaveLength(1);
  });

  it("keeps the editor selection and leaves the document alone while open", () => {
    editor.commands.setTextSelection({ from: 6, to: 8 });
    const before = editor.getJSON();
    const { from, to } = editor.state.selection;

    open("blockMenu");
    type("div");
    key("ArrowDown");

    expect(editor.state.selection.from).toBe(from);
    expect(editor.state.selection.to).toBe(to);
    expect(editor.getJSON()).toEqual(before);
  });

  it("returns focus to the editor when it closes", () => {
    const focus = jest.spyOn(editor.view, "focus");
    open("blockMenu");

    key("Escape");

    expect(focus).toHaveBeenCalled();
  });

  it("calls beforeRun after closing and before the command", () => {
    const order: string[] = [];
    open("blockMenu", {
      onClose: () => order.push("close"),
      beforeRun: () => {
        order.push("beforeRun");
        editor.commands.setTextSelection(2);
      },
    });

    type("h2");
    key("Enter");

    expect(order).toEqual(["close", "beforeRun"]);
    expect(editor.state.doc.child(0).type.name).toBe("heading");
  });

  it("does not call beforeRun when dismissed", () => {
    const beforeRun = jest.fn();
    open("blockMenu", { beforeRun });

    key("Escape");

    expect(beforeRun).not.toHaveBeenCalled();
  });

  it("anchors to a rectangle (the caret) as well as an element", () => {
    const rect = {
      left: 10,
      right: 10,
      top: 10,
      bottom: 30,
      width: 0,
      height: 20,
      x: 10,
      y: 10,
    } as DOMRect;

    handle = openBlockMenu({ editor, anchor: rect, surface: "blockMenu" });

    expect(isBlockMenuOpen()).toBe(true);
    expect(rows().length).toBeGreaterThan(0);
  });
});

describe("runBlockMenuCommand", () => {
  it("replaces the slash text for a command that supports a range", () => {
    editor.commands.setContent("<p>/h2</p>");

    runBlockMenuCommand(editor, "heading.set2", { range: { from: 1, to: 4 } });

    const first = editor.state.doc.child(0);
    expect(first.type.name).toBe("heading");
    expect(first.textContent).toBe("");
  });
});

describe("openBlockMenu: block handle options", () => {
  beforeEach(() => {
    setAiState({ text: true, vision: false });
    editor.commands.setTextSelection(7);
  });

  afterEach(() => setAiState({ text: false, vision: false }));

  it("hides Ask agent while text AI is off", () => {
    setAiState({ text: false, vision: false });
    open("blockHandle");

    expect(menuLabels()).toEqual([
      "Turn into",
      "Duplicate",
      "Move up",
      "Move down",
      "Copy link to block",
      "Delete block",
    ]);
  });

  it("lists Turn into, Duplicate, Move up/down, Copy link and a danger Delete last", () => {
    open("blockHandle");

    expect(menuLabels()).toEqual([
      "Turn into",
      "Duplicate",
      "Move up",
      "Move down",
      "Copy link to block",
      "Delete block",
    ]);
    const last = menuItems()[menuItems().length - 1];
    expect(last.classList.contains("ui-menu-item-danger")).toBe(true);
    expect(
      menuItems()
        .slice(0, -1)
        .some((el) => el.classList.contains("ui-menu-item-danger")),
    ).toBe(false);
  });

  it("separates Delete from the other actions", () => {
    open("blockHandle");

    const separators = document.querySelectorAll(
      '.ui-menu [role="separator"], [role="menu"] [role="separator"]',
    );
    expect(separators.length).toBeGreaterThanOrEqual(1);
  });

  it("opens Turn into as a sub-level with a way back", () => {
    open("blockHandle");

    menuItems()[0].click();

    const labels = menuLabels();
    expect(labels[0]).toBe("Back");
    expect(labels).toEqual(
      expect.arrayContaining(["Paragraph", "Heading 1", "Bullet list"]),
    );
    expect(labels).not.toContain("Delete block");

    menuItems()[0].click();
    expect(menuLabels()[0]).toBe("Turn into");
  });

  it("turns the block into the chosen type", () => {
    open("blockHandle");
    menuItems()[0].click();

    menuItems()
      .find((el) => labelOf(el) === "Heading 1")!
      .click();

    const block = editor.state.doc.child(1);
    expect(block.type.name).toBe("heading");
    expect(block.attrs.level).toBe(1);
    expect(isBlockMenuOpen()).toBe(false);
  });

  it("deletes the block under the cursor", () => {
    open("blockHandle");

    menuItems()
      .find((el) => labelOf(el) === "Delete block")!
      .click();

    const texts: string[] = [];
    editor.state.doc.forEach((node) => texts.push(node.textContent));
    expect(texts).toEqual(["One", "Three"]);
  });

  it("duplicates the block", () => {
    open("blockHandle");

    menuItems()
      .find((el) => labelOf(el) === "Duplicate")!
      .click();

    const texts: string[] = [];
    editor.state.doc.forEach((node) => texts.push(node.textContent));
    expect(texts).toEqual(["One", "Two", "Two", "Three"]);
  });

  it("runs nothing when dismissed", () => {
    const before = editor.getJSON();
    const onClose = jest.fn();
    open("blockHandle", { onClose });

    key("Escape", menuItems()[0]);

    expect(editor.getJSON()).toEqual(before);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("offers no Turn into for a block that is not text", () => {
    editor.commands.setContent("<p>One</p><hr><p>Three</p>");
    editor.commands.setNodeSelection(5);

    open("blockHandle");

    expect(menuLabels()).not.toContain("Turn into");
    expect(menuLabels()).toContain("Delete block");
  });
});
