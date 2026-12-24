/** @jest-environment jsdom */

/**
 * Tests for the Copy/Paste as markdown keyboard shortcuts added to
 * createKeydownHandler: Mod+Shift+C (copy as markdown) and
 * Mod+Shift+Alt+V (paste as markdown, offset from Mod+Shift+V which is
 * already "Paste without formatting").
 */

jest.mock("../../../webview/utils/copyMarkdown", () => ({
  pasteMarkdownIntoEditor: jest.fn(),
}));

import { createKeydownHandler } from "../../../webview/features/keyboardShortcuts";
import { pasteMarkdownIntoEditor } from "../../../webview/utils/copyMarkdown";
import * as searchOverlay from "../../../webview/features/searchOverlay";
import * as editorCommands from "../../../webview/core/editorCommands";
import type { Editor } from "@tiptap/core";

function makeMockEditor(selectionEmpty: boolean, dom?: HTMLElement) {
  return {
    state: {
      selection: { empty: selectionEmpty, to: 3 },
    },
    view: { dom: dom ?? document.createElement("div") },
    chain: jest.fn(),
  } as unknown as Editor;
}

function makeKeyEvent(
  key: string,
  opts: { shiftKey?: boolean; altKey?: boolean; metaKey?: boolean } = {},
): KeyboardEvent {
  return new KeyboardEvent("keydown", {
    key,
    shiftKey: opts.shiftKey ?? false,
    altKey: opts.altKey ?? false,
    metaKey: opts.metaKey ?? true,
    cancelable: true,
  });
}

describe("createKeydownHandler — Copy/Paste as markdown shortcuts", () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it("Mod+Shift+C dispatches copyAsMarkdown when there is a selection", () => {
    const editor = makeMockEditor(false);
    const handler = createKeydownHandler({
      getEditor: () => editor,
      immediateUpdate: jest.fn(),
    });

    const listener = jest.fn();
    window.addEventListener("copyAsMarkdown", listener);
    const event = makeKeyEvent("c", { shiftKey: true });
    handler(event);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
    window.removeEventListener("copyAsMarkdown", listener);
  });

  it("Mod+Shift+C does nothing when the selection is empty", () => {
    const editor = makeMockEditor(true);
    const handler = createKeydownHandler({
      getEditor: () => editor,
      immediateUpdate: jest.fn(),
    });

    const listener = jest.fn();
    window.addEventListener("copyAsMarkdown", listener);
    handler(makeKeyEvent("c", { shiftKey: true }));

    expect(listener).not.toHaveBeenCalled();
    window.removeEventListener("copyAsMarkdown", listener);
  });

  it("Mod+Shift+Alt+V calls pasteMarkdownIntoEditor", () => {
    const editor = makeMockEditor(false);
    const handler = createKeydownHandler({
      getEditor: () => editor,
      immediateUpdate: jest.fn(),
    });

    handler(makeKeyEvent("v", { shiftKey: true, altKey: true }));

    expect(pasteMarkdownIntoEditor).toHaveBeenCalledWith(editor);
  });

  it("Mod+Shift+Alt+V already run by the editor keymap is not run again (spec 136 CommandKeymaps)", () => {
    const dom = document.createElement("div");
    document.body.appendChild(dom);
    const editor = makeMockEditor(false, dom);
    const handler = createKeydownHandler({
      getEditor: () => editor,
      immediateUpdate: jest.fn(),
    });

    // ProseMirror's keymap ran markdown.paste and called preventDefault
    // before the event bubbled to the document listener.
    const event = makeKeyEvent("v", { shiftKey: true, altKey: true });
    event.preventDefault();
    const stop = jest.spyOn(event, "stopPropagation");
    dom.dispatchEvent(event);
    handler(event);

    expect(pasteMarkdownIntoEditor).not.toHaveBeenCalled();
    // Still kept away from VS Code's keybinding forwarding.
    expect(stop).toHaveBeenCalled();
    dom.remove();
  });

  it("Mod+Shift+V (without Alt) does not trigger paste-as-markdown (reserved for 'Paste without formatting')", () => {
    const editor = makeMockEditor(false);
    const handler = createKeydownHandler({
      getEditor: () => editor,
      immediateUpdate: jest.fn(),
    });

    handler(makeKeyEvent("v", { shiftKey: true }));

    expect(pasteMarkdownIntoEditor).not.toHaveBeenCalled();
  });
});

describe("createKeydownHandler — Replace shortcut", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  // jsdom reports a non-Mac platform, so the Windows/Linux binding applies.
  it("Ctrl+H opens the find bar with the replace row", () => {
    const editor = makeMockEditor(true);
    const show = jest
      .spyOn(searchOverlay, "showSearchOverlay")
      .mockImplementation(() => {});
    const handler = createKeydownHandler({
      getEditor: () => editor,
      immediateUpdate: jest.fn(),
    });
    const event = new KeyboardEvent("keydown", {
      key: "h",
      ctrlKey: true,
      cancelable: true,
    });

    handler(event);

    expect(show).toHaveBeenCalledWith(editor, { replace: true });
    expect(event.defaultPrevented).toBe(true);
  });

  it("Ctrl+F still opens the find bar without the replace row", () => {
    const editor = makeMockEditor(true);
    const show = jest
      .spyOn(searchOverlay, "showSearchOverlay")
      .mockImplementation(() => {});
    const handler = createKeydownHandler({
      getEditor: () => editor,
      immediateUpdate: jest.fn(),
    });

    handler(new KeyboardEvent("keydown", { key: "f", ctrlKey: true }));

    expect(show).toHaveBeenCalledWith(editor);
  });
});

describe("createKeydownHandler — target scoping", () => {
  let root: HTMLElement;
  let inside: HTMLElement;
  let input: HTMLInputElement;
  let setTextSelection: jest.Mock;
  let editor: Editor;

  /** Dispatch `init` from `target` through a document listener. */
  function press(target: Element, init: KeyboardEventInit): KeyboardEvent {
    const handler = createKeydownHandler({
      getEditor: () => editor,
      immediateUpdate,
    });
    document.addEventListener("keydown", handler);
    const event = new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      ...init,
    });
    target.dispatchEvent(event);
    document.removeEventListener("keydown", handler);
    return event;
  }

  let immediateUpdate: jest.Mock;

  beforeEach(() => {
    root = document.createElement("div");
    root.contentEditable = "true";
    inside = document.createElement("p");
    root.appendChild(inside);
    input = document.createElement("input");
    document.body.append(root, input);
    editor = makeMockEditor(false, root);
    setTextSelection = jest.fn(() => ({ run: jest.fn() }));
    (editor.chain as jest.Mock).mockReturnValue({ setTextSelection });
    immediateUpdate = jest.fn();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("Escape inside the editor collapses the selection", () => {
    press(inside, { key: "Escape" });
    expect(setTextSelection).toHaveBeenCalledWith(3);
  });

  it("Escape in an input outside the editor leaves the selection alone", () => {
    press(input, { key: "Escape" });
    expect(setTextSelection).not.toHaveBeenCalled();
  });

  it("Escape does not collapse the selection while a menu is open", () => {
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    document.body.appendChild(menu);
    press(inside, { key: "Escape" });
    expect(setTextSelection).not.toHaveBeenCalled();
  });

  it("Escape already handled by someone else is ignored", () => {
    inside.addEventListener("keydown", (e) => e.preventDefault());
    press(inside, { key: "Escape" });
    expect(setTextSelection).not.toHaveBeenCalled();
  });

  it("Mod+K only opens the link editor from inside the editor", () => {
    const run = jest
      .spyOn(editorCommands, "runEditorCommand")
      .mockImplementation(() => undefined);

    const outside = press(document.body, { key: "k", ctrlKey: true });
    expect(run).not.toHaveBeenCalled();
    expect(outside.defaultPrevented).toBe(false);

    const within = press(inside, { key: "k", ctrlKey: true });
    expect(run).toHaveBeenCalledWith("link.edit", editor);
    expect(within.defaultPrevented).toBe(true);
  });

  it("ignores shortcuts typed in an input outside the editor", () => {
    const show = jest
      .spyOn(searchOverlay, "showSearchOverlay")
      .mockImplementation(() => {});
    const event = press(input, { key: "f", ctrlKey: true });
    expect(show).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it("save works from an input outside the editor and does not flash", () => {
    const event = press(input, { key: "s", ctrlKey: true });
    expect(immediateUpdate).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
    expect(document.body.style.opacity).toBe("");
  });
});
