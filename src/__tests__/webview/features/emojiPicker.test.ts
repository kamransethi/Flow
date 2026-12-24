/** @jest-environment jsdom */

/**
 * Spec 139, acceptance 12: the emoji picker is a labelled dialog, focuses its
 * search field when it opens, and Escape closes it and hands focus back to the
 * editor. The web component is replaced by a stub whose shadow root holds a
 * search input, which is what emoji-picker-element renders.
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";

jest.mock("emoji-picker-element", () => {
  class StubPicker extends HTMLElement {
    constructor() {
      super();
      const root = this.attachShadow({ mode: "open" });
      const input = document.createElement("input");
      input.className = "search";
      input.type = "search";
      root.appendChild(input);
    }
  }
  if (!customElements.get("emoji-picker")) {
    customElements.define("emoji-picker", StubPicker);
  }
  return {};
});

import {
  closeEmojiPicker,
  showEmojiPicker,
} from "../../../webview/features/emojiPicker";

// jsdom lacks Range geometry, which ProseMirror uses to scroll the caret.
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

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 50));

const root = (): HTMLElement | null =>
  document.querySelector<HTMLElement>('.emoji-picker-overlay [role="dialog"]');

beforeEach(() => {
  document.body.innerHTML = "";
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [StarterKit],
    content: "<p>Hello</p>",
  });
  editor.view.dom.focus();
});

afterEach(() => {
  closeEmojiPicker();
  editor.destroy();
});

describe("emoji picker accessibility", () => {
  it("exposes a dialog with an accessible name", () => {
    showEmojiPicker(editor, { x: 10, y: 10 });
    const dialog = root();
    expect(dialog).not.toBeNull();
    expect(dialog!.getAttribute("aria-label")).toBeTruthy();
  });

  it("focuses the search input when it opens", async () => {
    showEmojiPicker(editor, { x: 10, y: 10 });
    await flush();
    const picker = document.querySelector("emoji-picker")!;
    expect(picker.shadowRoot!.activeElement).toBe(
      picker.shadowRoot!.querySelector("input"),
    );
  });

  it("closes on Escape and returns focus to the editor", async () => {
    showEmojiPicker(editor, { x: 10, y: 10 });
    await flush();
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await flush();
    expect(document.querySelector(".emoji-picker-overlay")).toBeNull();
    expect(editor.view.dom.contains(document.activeElement)).toBe(true);
  });
});
