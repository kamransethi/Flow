/** @jest-environment jsdom */

/**
 * Spec 139, acceptance 9 (key-to-command mapping): Mod+. opens the block
 * (handle) menu for the block that holds the caret. Anchoring against the real
 * handle is covered by the Playwright block-menu spec.
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { createKeydownHandler } from "../../../webview/features/keyboardShortcuts";
import { openBlockMenu } from "../../../webview/core/blockMenu";

jest.mock("../../../webview/core/blockMenu", () => ({
  openBlockMenu: jest.fn(() => ({ close: jest.fn() })),
  isBlockMenuOpen: jest.fn(() => false),
}));

let editor: Editor;
let handler: (e: KeyboardEvent) => void;

function key(init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key: ".",
    bubbles: true,
    cancelable: true,
    ...init,
  });
  editor.view.dom.dispatchEvent(event);
  handler(event);
  return event;
}

// jsdom lacks Range geometry, which ProseMirror uses to place the caret.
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
  document.body.innerHTML = "";
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [StarterKit],
    content: "<p>One</p><h2>Two</h2>",
  });
  editor.view.dom.focus();
  handler = createKeydownHandler({
    getEditor: () => editor,
    immediateUpdate: jest.fn(),
  });
  (openBlockMenu as jest.Mock).mockClear();
});

afterEach(() => editor.destroy());

describe("Mod+. opens the block menu", () => {
  it.each([
    ["Cmd+.", { metaKey: true }],
    ["Ctrl+.", { ctrlKey: true }],
  ])("%s opens the handle menu for the caret block", (_n, init) => {
    editor.commands.setTextSelection(7);
    const event = key(init);
    expect(event.defaultPrevented).toBe(true);
    expect(openBlockMenu).toHaveBeenCalledTimes(1);
    const opts = (openBlockMenu as jest.Mock).mock.calls[0][0];
    expect(opts.surface).toBe("blockHandle");
    expect(opts.editor).toBe(editor);
    expect(opts.anchor).toBeTruthy();
  });

  it("does nothing for a bare period", () => {
    key({});
    expect(openBlockMenu).not.toHaveBeenCalled();
  });

  it("does nothing when the key is typed outside the editor", () => {
    const input = document.body.appendChild(document.createElement("input"));
    const event = new KeyboardEvent("keydown", {
      key: ".",
      metaKey: true,
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(event);
    handler(event);
    expect(openBlockMenu).not.toHaveBeenCalled();
  });
});
