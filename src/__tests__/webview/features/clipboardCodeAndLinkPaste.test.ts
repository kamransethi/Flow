/** @jest-environment jsdom */

/**
 * Paste into code blocks inserts literal text (T-04), and a bare URL pasted
 * over a text selection links the selection instead of replacing it (T-16).
 */

jest.mock("../../../webview/utils/vscodeApi", () => ({
  getVscodeApi: () => ({ postMessage: jest.fn() }),
}));

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TextSelection } from "@tiptap/pm/state";
import { setupClipboardHandlers } from "../../../webview/features/image/clipboardHandling";

let editor: Editor;
let teardown: () => void;

function paste(data: Record<string, string>): Event {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      getData: (type: string) => data[type] ?? "",
      items: [],
      files: [],
      types: Object.keys(data),
    },
  });
  editor.view.dom.dispatchEvent(event);
  return event;
}

function setup(content: string): void {
  const element = document.createElement("div");
  document.body.appendChild(element);
  editor = new Editor({ element, extensions: [StarterKit], content });
  teardown = setupClipboardHandlers(() => editor);
}

function select(from: number, to: number): void {
  editor.view.dispatch(
    editor.state.tr.setSelection(
      TextSelection.create(editor.state.doc, from, to),
    ),
  );
}

afterEach(() => {
  teardown();
  editor.destroy();
  document.body.innerHTML = "";
});

describe("paste into a code block", () => {
  it("inserts HTML/JSX as literal text inside the block", () => {
    setup("<pre><code>x</code></pre>");
    select(2, 2);
    const code = '<div className="a">\n  <span>hi</span>\n</div>';

    const event = paste({ "text/plain": code, "text/html": code });

    expect(event.defaultPrevented).toBe(true);
    // Nothing escapes the block (StarterKit may add an empty trailing paragraph).
    expect(editor.state.doc.firstChild?.type.name).toBe("codeBlock");
    expect(editor.state.doc.firstChild?.textContent).toBe(`x${code}`);
    expect(editor.state.doc.textContent).toBe(`x${code}`);
  });

  it("unwraps a fenced block and replaces the selection", () => {
    setup("<pre><code>abc</code></pre>");
    select(1, 4);

    paste({ "text/plain": "```html\n<b>bold</b>\n```" });

    expect(editor.state.doc.firstChild?.type.name).toBe("codeBlock");
    expect(editor.state.doc.firstChild?.textContent).toBe("<b>bold</b>");
  });
});

describe("paste a URL over selected text", () => {
  it("links the selection instead of replacing it", () => {
    setup("<p>see docs here</p>");
    select(5, 9); // "docs"

    const event = paste({ "text/plain": "https://example.com/docs" });

    expect(event.defaultPrevented).toBe(true);
    expect(editor.state.doc.textContent).toBe("see docs here");
    expect(editor.getHTML()).toContain('href="https://example.com/docs"');
    expect(editor.getHTML()).toMatch(/<a [^>]*>docs<\/a>/);
  });

  it("replaces the selection when the text is not a single URL", () => {
    setup("<p>see docs here</p>");
    select(5, 9);

    paste({ "text/plain": "https://example.com and more" });

    expect(editor.getHTML()).not.toMatch(/<a [^>]*>docs<\/a>/);
  });

  it("does not link inside inline code", () => {
    setup("<p>see <code>docs</code> here</p>");
    select(5, 9);

    paste({ "text/plain": "https://example.com" });

    expect(editor.getHTML()).not.toContain('href="https://example.com"');
  });
});
