/** @jest-environment jsdom */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { HeadingFolds } from "../../webview/extensions/headingFolds";
import {
  BlockSelection,
  selectedBlocks,
} from "../../webview/extensions/blockSelection";

let editor: Editor;

function mount(content: string, extensions = [HeadingFolds]): Editor {
  const element = document.createElement("div");
  document.body.appendChild(element);
  editor = new Editor({
    element,
    extensions: [StarterKit, ...extensions],
    content,
  });
  return editor;
}

function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  editor.view.dom.dispatchEvent(event);
  return event;
}

afterEach(() => {
  editor?.destroy();
  document.body.innerHTML = "";
});

describe("collapsible sections", () => {
  it("collapses the blocks under a heading and shows the hidden count", () => {
    mount(
      "<h2>One</h2><p>A</p><p>B</p><h2>Two</h2><p>C</p><h3>Sub</h3><p>D</p>",
    );
    expect(
      editor.view.dom.querySelectorAll(".heading-fold-toggle"),
    ).toHaveLength(3);
    const toggle = editor.view.dom.querySelector<HTMLButtonElement>(
      ".heading-fold-toggle",
    )!;
    expect(toggle.tabIndex).toBe(-1);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    toggle.click();
    expect(document.querySelectorAll(".heading-folded")).toHaveLength(2);
    expect(
      document.querySelector('[data-testid="heading-fold-count"]')?.textContent,
    ).toBe("2 blocks hidden");
    expect(
      editor.view.dom
        .querySelector(".heading-fold-toggle")
        ?.getAttribute("aria-expanded"),
    ).toBe("false");
    editor.view.dom
      .querySelector<HTMLButtonElement>(".heading-fold-toggle")!
      .click();
    expect(document.querySelectorAll(".heading-folded")).toHaveLength(0);
  });

  it("never writes fold state into the document", () => {
    mount("<h2>One</h2><p>A</p><h2>Two</h2><p>B</p>");
    const before = JSON.stringify(editor.getJSON());
    editor.view.dom
      .querySelector<HTMLButtonElement>(".heading-fold-toggle")!
      .click();
    expect(JSON.stringify(editor.getJSON())).toBe(before);
  });
});

describe("multi-block selection", () => {
  function setup(): void {
    mount("<p>One</p><p>Two</p><p>Three</p>", [BlockSelection]);
    editor.commands.setTextSelection(2);
  }
  const paragraphs = () =>
    [...editor.view.dom.querySelectorAll("p")].map((p) => p.textContent);

  it("selects the current block with Esc, extends with Shift+ArrowDown and clears with Esc", () => {
    setup();
    press("Escape");
    expect(editor.view.dom.querySelectorAll(".block-selected")).toHaveLength(1);
    const bar = document.querySelector('[data-testid="block-selection-bar"]');
    expect(bar?.textContent).toContain("1 block selected");
    press("ArrowDown", { shiftKey: true });
    expect(editor.view.dom.querySelectorAll(".block-selected")).toHaveLength(2);
    expect(bar?.textContent).toContain("2 blocks selected");
    press("Escape");
    expect(editor.view.dom.querySelectorAll(".block-selected")).toHaveLength(0);
    expect(
      document.querySelector('[data-testid="block-selection-bar"]'),
    ).toBeNull();
  });

  it("duplicates, moves and deletes the selected blocks", () => {
    setup();
    press("Escape");
    press("ArrowDown", { shiftKey: true });
    document
      .querySelector<HTMLButtonElement>('[data-testid="block-selection-down"]')!
      .click();
    expect(paragraphs()).toEqual(["Three", "One", "Two"]);
    expect(
      selectedBlocks(editor.state)?.blocks.map((b) => b.node.textContent),
    ).toEqual(["One", "Two"]);
    document
      .querySelector<HTMLButtonElement>(
        '[data-testid="block-selection-duplicate"]',
      )!
      .click();
    expect(paragraphs()).toEqual(["Three", "One", "Two", "One", "Two"]);
    setup();
    press("Escape");
    press("ArrowDown", { shiftKey: true });
    document
      .querySelector<HTMLButtonElement>(
        '[data-testid="block-selection-delete"]',
      )!
      .click();
    expect(paragraphs()).toEqual(["Three"]);
  });

  it("supports keyboard move and edit", () => {
    setup();
    press("Escape");
    press("ArrowDown", { altKey: true, shiftKey: true });
    expect(paragraphs()).toEqual(["Two", "One", "Three"]);
    press("Enter");
    expect(selectedBlocks(editor.state)).toBeNull();
    expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
    expect(editor.state.selection.$from.parent.textContent).toBe("One");
  });
});
