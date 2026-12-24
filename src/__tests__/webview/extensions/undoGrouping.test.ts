/** @jest-environment jsdom */

/**
 * T-28 / §9.7: undo groups close on Enter and on any block-structure change,
 * using the real production `undoRedo` (StarterKit) and input rules.
 */

import type { Editor } from "@tiptap/core";
import { buildPanelsTestEditor } from "../../extensions/panels/testEditorHelper";
import { setMarkdownContentWithoutHistory } from "../../../webview/core/editorExtensions";

let editor: Editor | undefined;

afterEach(() => {
  editor?.destroy();
  editor = undefined;
});

function mount(): Editor {
  const element = document.createElement("div");
  document.body.appendChild(element);
  editor = buildPanelsTestEditor(["undoGrouping", "markdownInputRules"], {
    element,
  });
  return editor;
}

function typeText(target: Editor, text: string): void {
  for (const ch of text) {
    const { from, to } = target.state.selection;
    const handled = target.view.someProp("handleTextInput", (f) =>
      f(target.view, from, to, ch, () =>
        target.state.tr.insertText(ch, from, to),
      ),
    );
    if (!handled) {
      target.view.dispatch(target.state.tr.insertText(ch, from, to));
    }
  }
}

function pressKey(target: Editor, key: string): boolean {
  const event = new KeyboardEvent("keydown", { key });
  return (
    target.view.someProp("handleKeyDown", (f) => f(target.view, event)) ?? false
  );
}

function blocks(target: Editor): string[] {
  const out: string[] = [];
  target.state.doc.forEach((node) => {
    out.push(`${node.type.name}:${node.textContent}`);
  });
  // StarterKit's trailing node appends an empty paragraph after a heading.
  if (out.length > 1 && out[out.length - 1] === "paragraph:") out.pop();
  return out;
}

describe("T-28: undo grouping", () => {
  it("Undo after abc, Enter, def keeps the abc paragraph", () => {
    const e = mount();
    setMarkdownContentWithoutHistory(e, "");
    typeText(e, "abc");
    expect(pressKey(e, "Enter")).toBe(true);
    typeText(e, "def");
    expect(blocks(e)).toEqual(["paragraph:abc", "paragraph:def"]);
    e.commands.undo();
    expect(blocks(e)).toEqual(["paragraph:abc"]);
    e.commands.undo();
    expect(e.state.doc.textContent).toBe("");
  });

  it("turning a paragraph into a heading is its own undo step", () => {
    const e = mount();
    setMarkdownContentWithoutHistory(e, "");
    typeText(e, "abc");
    e.commands.setHeading({ level: 2 });
    expect(blocks(e)).toEqual(["heading:abc"]);
    e.commands.undo();
    expect(blocks(e)).toEqual(["paragraph:abc"]);
  });

  it("plain typing within a line stays one undo step", () => {
    const e = mount();
    setMarkdownContentWithoutHistory(e, "");
    typeText(e, "hello");
    e.commands.undo();
    expect(e.state.doc.textContent).toBe("");
  });

  it("an input-rule heading can still be reverted with Backspace", () => {
    const e = mount();
    // A following paragraph keeps the trailing-node plugin from appending one
    // (which would clear the input-rule undo state regardless of grouping).
    setMarkdownContentWithoutHistory(e, "x\n\ntail");
    e.commands.setTextSelection({ from: 1, to: 2 });
    e.commands.deleteSelection();
    typeText(e, "# ");
    expect(blocks(e)).toEqual(["heading:", "paragraph:tail"]);
    expect(pressKey(e, "Backspace")).toBe(true);
    expect(blocks(e)).toEqual(["paragraph:# ", "paragraph:tail"]);
  });

  it("loading a document stays out of history", () => {
    const e = mount();
    setMarkdownContentWithoutHistory(e, "# Title\n\nBody");
    expect(e.can().undo()).toBe(false);
  });
});
