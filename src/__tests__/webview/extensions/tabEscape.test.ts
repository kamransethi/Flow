/** @jest-environment jsdom */

/**
 * Spec 139, acceptance 10 and 11: Tab is not a keyboard trap (WCAG 2.1.2).
 * Real editor with the production TabIndentation extension. A key "leaves the
 * editor" when the editor did not handle it, i.e. the keydown was not
 * default-prevented and the browser moves focus.
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import CodeBlock from "@tiptap/extension-code-block";
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from "@tiptap/extension-table";
import { TabIndentation } from "../../../webview/extensions/tabIndentation";
import { createKeydownHandler } from "../../../webview/features/keyboardShortcuts";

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

let editor: Editor;
let keydown: (e: KeyboardEvent) => void;

function make(html: string): void {
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [
      StarterKit.configure({ codeBlock: false }),
      CodeBlock.configure({ enableTabIndentation: true }),
      TaskList,
      TaskItem,
      Table,
      TableRow,
      TableHeader,
      TableCell,
      TabIndentation,
    ],
    content: html,
  });
  keydown = createKeydownHandler({
    getEditor: () => editor,
    immediateUpdate: jest.fn(),
  });
  document.addEventListener("keydown", keydown);
  editor.view.dom.focus();
}

/** Sends a key to the editor; returns whether the editor kept it. */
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

/** Puts the caret at the end of the first text node containing `needle`. */
function caretIn(needle: string): void {
  let target = -1;
  editor.state.doc.descendants((node, pos) => {
    if (target < 0 && node.isText && node.text?.includes(needle)) {
      target = pos + node.nodeSize;
    }
  });
  editor.commands.setTextSelection(target);
}

const text = (): string => editor.state.doc.textContent;

afterEach(() => {
  document.removeEventListener("keydown", keydown);
  editor.destroy();
  document.body.innerHTML = "";
  jest.useRealTimers();
});

describe("AC10: Tab leaves from non-indentable contexts", () => {
  it.each([
    ["a paragraph", "<p>Hello</p>"],
    ["a heading", "<h2>Hello</h2>"],
    ["a blockquote", "<blockquote><p>Hello</p></blockquote>"],
  ])("Tab in %s is not swallowed and inserts nothing", (_n, html) => {
    make(html);
    editor.commands.setTextSelection(3);
    const before = editor.getHTML();
    const event = press("Tab");
    expect(event.defaultPrevented).toBe(false);
    expect(editor.getHTML()).toBe(before);
  });

  it("Shift+Tab in a paragraph is not swallowed either", () => {
    make("<p>Hello</p>");
    editor.commands.setTextSelection(3);
    const event = press("Tab", { shiftKey: true });
    expect(event.defaultPrevented).toBe(false);
    expect(text()).toBe("Hello");
  });

  it("Tab in a list item still indents it", () => {
    make("<ul><li><p>One</p></li><li><p>Two</p></li></ul>");
    caretIn("Two");
    const event = press("Tab");
    expect(event.defaultPrevented).toBe(true);
    expect(editor.getHTML()).toMatch(/<ul>.*<ul>/);
  });

  it("Tab in a code block still keeps its job", () => {
    make("<pre><code>let a</code></pre>");
    editor.commands.setTextSelection(3);
    const before = editor.getHTML();
    const event = press("Tab");
    expect(event.defaultPrevented).toBe(true);
    expect(editor.getHTML()).not.toBe(before);
  });

  it("Tab in a table cell still moves to the next cell", () => {
    make(
      "<table><tr><th><p>A</p></th><th><p>B</p></th></tr><tr><td><p>1</p></td><td><p>2</p></td></tr></table>",
    );
    editor.commands.setTextSelection(3);
    const event = press("Tab");
    expect(event.defaultPrevented).toBe(true);
    expect(editor.state.selection.$from.parent.textContent).toBe("B");
  });
});

describe("AC11: Escape then Tab leaves from any context", () => {
  it("leaves from a paragraph", () => {
    make("<p>Hello</p>");
    editor.commands.setTextSelection(3);
    press("Escape");
    expect(press("Tab").defaultPrevented).toBe(false);
  });

  it("leaves from a list item instead of indenting", () => {
    make("<ul><li><p>One</p></li><li><p>Two</p></li></ul>");
    caretIn("Two");
    const before = editor.getHTML();
    press("Escape");
    expect(press("Tab").defaultPrevented).toBe(false);
    expect(editor.getHTML()).toBe(before);
  });

  it("leaves from a code block and a table cell", () => {
    make("<pre><code>let a</code></pre>");
    editor.commands.setTextSelection(3);
    press("Escape");
    expect(press("Tab").defaultPrevented).toBe(false);
    editor.destroy();
    document.removeEventListener("keydown", keydown);

    make("<table><tr><td><p>1</p></td><td><p>2</p></td></tr></table>");
    editor.commands.setTextSelection(3);
    press("Escape");
    expect(press("Tab").defaultPrevented).toBe(false);
  });

  it("Shift+Tab mirrors it", () => {
    make("<ul><li><p>One</p></li></ul>");
    caretIn("One");
    press("Escape");
    expect(press("Tab", { shiftKey: true }).defaultPrevented).toBe(false);
  });

  it("is cleared by any other key", () => {
    make("<ul><li><p>One</p></li><li><p>Two</p></li></ul>");
    caretIn("Two");
    press("Escape");
    press("ArrowLeft");
    expect(press("Tab").defaultPrevented).toBe(true);
  });

  it("is cleared by a timeout", () => {
    jest.useFakeTimers();
    make("<ul><li><p>One</p></li><li><p>Two</p></li></ul>");
    caretIn("Two");
    press("Escape");
    jest.advanceTimersByTime(60_000);
    expect(press("Tab").defaultPrevented).toBe(true);
  });

  it("is only armed for one Tab", () => {
    make("<ul><li><p>One</p></li><li><p>Two</p></li></ul>");
    caretIn("Two");
    press("Escape");
    expect(press("Tab").defaultPrevented).toBe(false);
    expect(press("Tab").defaultPrevented).toBe(true);
  });

  it("announces the armed state in a status element and clears it", () => {
    make("<p>Hello</p>");
    editor.commands.setTextSelection(3);
    const status = (): string =>
      Array.from(document.querySelectorAll('[role="status"], [aria-live]'))
        .map((el) => el.textContent ?? "")
        .join(" ");
    expect(status()).not.toMatch(/tab/i);
    press("Escape");
    expect(status()).toMatch(/tab/i);
    press("a");
    expect(status()).not.toMatch(/tab/i);
  });
});
