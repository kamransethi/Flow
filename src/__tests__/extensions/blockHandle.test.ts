/**
 * @jest-environment jsdom
 *
 * The margin handle: the "+" / grip element, the helpers that place the cursor
 * for it, and the extension that wires both to the block menu.
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { setAiState } from "../../webview/core/aiState";
import {
  findTopLevelBlock,
  isTextBlock,
  prepareInsertionPoint,
  selectBlockAt,
} from "../../webview/core/blockHandleActions";
import { isBlockMenuOpen } from "../../webview/core/blockMenu";
import {
  createBlockHandleElement,
  GRIP_CLICK_TOLERANCE,
} from "../../webview/core/uiDomBlockMenu";
import { createBlockHandleExtension } from "../../webview/extensions/blockHandle";

let editor: Editor | null = null;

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

afterEach(() => {
  editor?.destroy();
  editor = null;
  document.body.innerHTML = "";
});

function blockTexts(ed: Editor): string[] {
  const texts: string[] = [];
  ed.state.doc.forEach((node) => texts.push(node.textContent));
  return texts;
}

function makeEditor(html: string, extra: Editor["options"]["extensions"] = []) {
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [StarterKit, ...extra],
    content: html,
  });
  return editor;
}

describe("prepareInsertionPoint", () => {
  it("adds an empty paragraph after the block and puts the cursor in it", () => {
    const ed = makeEditor("<p>One</p><h2>Two</h2><p>Three</p>");
    const heading = findTopLevelBlock(ed, ed.state.doc.child(1), -1)!;

    expect(prepareInsertionPoint(ed, heading.pos)).toBe(true);

    expect(blockTexts(ed)).toEqual(["One", "Two", "", "Three"]);
    expect(ed.state.doc.child(2).type.name).toBe("paragraph");
    expect(ed.state.selection.$from.parent).toBe(ed.state.doc.child(2));
  });

  it("reuses the block when it is already an empty paragraph", () => {
    const ed = makeEditor("<p>One</p><p></p><p>Three</p>");
    const empty = findTopLevelBlock(ed, ed.state.doc.child(1), -1)!;

    prepareInsertionPoint(ed, empty.pos);

    expect(ed.state.doc.childCount).toBe(3);
    expect(ed.state.selection.$from.parent).toBe(ed.state.doc.child(1));
  });

  it("appends after the last block", () => {
    const ed = makeEditor("<p>One</p><p>Two</p>");
    const last = findTopLevelBlock(ed, ed.state.doc.child(1), -1)!;

    prepareInsertionPoint(ed, last.pos);

    expect(blockTexts(ed)).toEqual(["One", "Two", ""]);
  });

  it("returns false for a position that is not a block", () => {
    const ed = makeEditor("<p>One</p>");
    expect(prepareInsertionPoint(ed, 999)).toBe(false);
    expect(blockTexts(ed)).toEqual(["One"]);
  });
});

describe("selectBlockAt", () => {
  it("puts the cursor inside a text block", () => {
    const ed = makeEditor("<p>One</p><h2>Two</h2>");
    const heading = findTopLevelBlock(ed, ed.state.doc.child(1), -1)!;

    expect(selectBlockAt(ed, heading.pos)).toBe(true);

    expect(ed.state.selection.$from.parent.type.name).toBe("heading");
  });

  it("selects a block that cannot hold a cursor", () => {
    const ed = makeEditor("<p>One</p><hr><p>Three</p>");
    const rule = findTopLevelBlock(ed, ed.state.doc.child(1), -1)!;

    selectBlockAt(ed, rule.pos);

    expect(ed.state.selection.constructor.name).toBe("NodeSelection");
  });
});

describe("isTextBlock", () => {
  it("is true for text blocks and list wrappers, false for a rule", () => {
    const ed = makeEditor("<h2>Two</h2><ul><li>a</li></ul><hr>");
    expect(isTextBlock(ed.state.doc.child(0))).toBe(true);
    expect(isTextBlock(ed.state.doc.child(1))).toBe(true);
    expect(isTextBlock(ed.state.doc.child(2))).toBe(false);
  });
});

describe("createBlockHandleElement", () => {
  const build = () => {
    const onAdd = jest.fn();
    const onGrip = jest.fn();
    const el = createBlockHandleElement({
      addLabel: "Add block",
      gripLabel: "Drag to move, click for options",
      onAdd,
      onGrip,
    });
    document.body.append(el);
    const add = el.querySelector<HTMLElement>(".ui-block-handle-add")!;
    const grip = el.querySelector<HTMLElement>(".ui-block-handle-grip")!;
    return { el, add, grip, onAdd, onGrip };
  };
  const mouse = (type: string, x: number, y: number) =>
    new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });

  it("shows a labelled add button beside a grip", () => {
    const { el, add, grip } = build();

    expect(el.classList.contains("ui-block-handle")).toBe(true);
    expect(add.getAttribute("aria-label")).toBe("Add block");
    expect(add.classList.contains("ui-icon-button")).toBe(true);
    expect(grip.getAttribute("aria-label")).toBe(
      "Drag to move, click for options",
    );
    expect(add.compareDocumentPosition(grip)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("opens the add menu from the button, anchored to it", () => {
    const { add, onAdd, onGrip } = build();

    add.click();

    expect(onAdd).toHaveBeenCalledWith(add);
    expect(onGrip).not.toHaveBeenCalled();
  });

  it("opens the options for a click on the grip", () => {
    const { grip, onGrip } = build();

    grip.dispatchEvent(mouse("mousedown", 20, 20));
    grip.dispatchEvent(mouse("click", 21, 20));

    expect(onGrip).toHaveBeenCalledWith(grip);
  });

  it("does not open the options after the grip was dragged", () => {
    const { grip, onGrip } = build();

    grip.dispatchEvent(mouse("mousedown", 20, 20));
    grip.dispatchEvent(mouse("click", 20, 20 + GRIP_CLICK_TOLERANCE + 6));

    expect(onGrip).not.toHaveBeenCalled();
  });

  it("opens the options from the keyboard", () => {
    const { grip, onGrip } = build();

    grip.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );

    expect(onGrip).toHaveBeenCalledTimes(1);
  });
});

describe("createBlockHandleExtension", () => {
  const hover = (
    ed: Editor,
    ext: ReturnType<typeof createBlockHandleExtension>,
    index: number,
  ) => {
    ext.options.onNodeChange({ editor: ed, node: ed.state.doc.child(index) });
  };
  const handleEl = (name: string) => document.querySelector<HTMLElement>(name)!;
  const menuLabels = () =>
    Array.from(document.querySelectorAll(".ui-menu-text")).map(
      (el) => el.textContent,
    );
  const type = (value: string) => {
    const input = document.querySelector<HTMLInputElement>(
      ".ui-block-menu-input",
    )!;
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
  };

  it("renders the shared handle in the editor", () => {
    makeEditor("<p>One</p>", [createBlockHandleExtension()]);

    expect(handleEl(".ui-block-handle")).not.toBeNull();
    expect(handleEl(".ui-block-handle-add")).not.toBeNull();
    expect(handleEl(".ui-block-handle-grip")).not.toBeNull();
  });

  it("inserts the chosen block on a new line after the hovered block", () => {
    const ext = createBlockHandleExtension();
    const ed = makeEditor("<p>One</p><h2>Two</h2><p>Three</p>", [ext]);
    hover(ed, ext, 1);

    handleEl(".ui-block-handle-add").click();
    expect(isBlockMenuOpen()).toBe(true);
    expect(blockTexts(ed)).toEqual(["One", "Two", "Three"]);

    type("quote");

    expect(blockTexts(ed)).toEqual(["One", "Two", "", "Three"]);
    expect(ed.state.doc.child(2).type.name).toBe("blockquote");
    expect(isBlockMenuOpen()).toBe(false);
  });

  it("leaves the document alone when the add menu is dismissed", () => {
    const ext = createBlockHandleExtension();
    const ed = makeEditor("<p>One</p><p>Two</p>", [ext]);
    hover(ed, ext, 0);

    handleEl(".ui-block-handle-add").click();
    document
      .querySelector(".ui-block-menu-input")!
      .dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );

    expect(blockTexts(ed)).toEqual(["One", "Two"]);
    expect(isBlockMenuOpen()).toBe(false);
  });

  it("opens the hovered block's options from the grip", () => {
    setAiState({ text: true, vision: false });
    const ext = createBlockHandleExtension();
    const ed = makeEditor("<p>One</p><h2>Two</h2><p>Three</p>", [ext]);
    hover(ed, ext, 1);

    const grip = handleEl(".ui-block-handle-grip");
    grip.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, clientX: 5, clientY: 5 }),
    );
    grip.dispatchEvent(
      new MouseEvent("click", { bubbles: true, clientX: 5, clientY: 5 }),
    );

    expect(menuLabels()).toEqual([
      "Turn into",
      "Duplicate",
      "Move up",
      "Move down",
      "Copy link to block",
      "Delete block",
    ]);
    expect(ed.state.selection.$from.parent.type.name).toBe("heading");

    document.querySelector<HTMLElement>(".ui-menu-item-danger")!.click();
    expect(blockTexts(ed)).toEqual(["One", "Three"]);
    setAiState({ text: false, vision: false });
  });

  it("does nothing when no block is hovered", () => {
    makeEditor("<p>One</p>", [createBlockHandleExtension()]);

    handleEl(".ui-block-handle-add").click();

    expect(isBlockMenuOpen()).toBe(false);
  });

  it("hides the handle while a mouse selection is dragged", async () => {
    const ed = makeEditor("<p>One</p>", [createBlockHandleExtension()]);
    const host = ed.view.dom.parentElement!;
    // TipTap emits "create" on the next tick, which is when the listener binds.
    await new Promise((resolve) => setTimeout(resolve, 0));
    document.elementFromPoint = () => null;

    ed.view.dom.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, button: 0 }),
    );
    expect(host.classList.contains("ui-block-handle-suppressed")).toBe(true);

    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    expect(host.classList.contains("ui-block-handle-suppressed")).toBe(false);
  });
});
