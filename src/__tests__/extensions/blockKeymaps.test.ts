/**
 * @jest-environment jsdom
 *
 * T-24: block keyboard shortcuts run the `block.*` editor commands, bound from
 * the shortcut in their metadata.
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import "../../webview/core/builtinCommands";
import { commandShortcutLabel } from "../../webview/core/editorCommands";
import { shortcutToKeymapKey } from "../../webview/extensions/blockKeymaps";
import { CommandKeymaps } from "../../webview/extensions/commandKeymaps";

let editor: Editor;

afterEach(() => {
  editor?.destroy();
  document.body.innerHTML = "";
});

function createEditor(html: string): Editor {
  return new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [StarterKit, CommandKeymaps],
    content: html,
  });
}

function blockTexts(): string[] {
  const texts: string[] = [];
  editor.state.doc.forEach((node) => texts.push(node.textContent));
  return texts;
}

function press(init: KeyboardEventInit): boolean {
  const event = new KeyboardEvent("keydown", init);
  return (
    editor.view.someProp("handleKeyDown", (f) => f(editor.view, event)) ?? false
  );
}

describe("shortcutToKeymapKey", () => {
  it("maps metadata shortcuts to ProseMirror key names", () => {
    expect(shortcutToKeymapKey({ mod: true, key: "D" })).toBe("Mod-d");
    expect(
      shortcutToKeymapKey({ alt: true, shift: true, key: "ArrowUp" }),
    ).toBe("Shift-Alt-ArrowUp");
  });
});

describe("block shortcut labels", () => {
  it("renders per OS from metadata", () => {
    expect(commandShortcutLabel("block.duplicate", "mac")).toBe("⌘D");
    expect(commandShortcutLabel("block.duplicate", "win")).toBe("Ctrl+D");
    expect(commandShortcutLabel("block.moveUp", "mac")).toBe("⇧⌥↑");
    expect(commandShortcutLabel("block.moveDown", "linux")).toBe(
      "Shift+Alt+Down",
    );
  });
});

describe("CommandKeymaps (block commands)", () => {
  // jsdom reports a non-Mac platform, so Mod is Ctrl.
  it("Mod-D duplicates the current block", () => {
    editor = createEditor("<p>One</p><p>Two</p>");
    editor.commands.setTextSelection(2);

    expect(press({ key: "d", ctrlKey: true })).toBe(true);
    expect(blockTexts()).toEqual(["One", "One", "Two"]);
  });

  it("Alt-Shift-ArrowDown / ArrowUp move the current block", () => {
    editor = createEditor("<p>One</p><p>Two</p><p>Three</p>");
    editor.commands.setTextSelection(2);

    expect(press({ key: "ArrowDown", altKey: true, shiftKey: true })).toBe(
      true,
    );
    expect(blockTexts()).toEqual(["Two", "One", "Three"]);

    expect(press({ key: "ArrowUp", altKey: true, shiftKey: true })).toBe(true);
    expect(blockTexts()).toEqual(["One", "Two", "Three"]);
  });

  it("consumes the move shortcut at an edge without changing the document", () => {
    editor = createEditor("<p>One</p><p>Two</p>");
    editor.commands.setTextSelection(2);

    expect(press({ key: "ArrowUp", altKey: true, shiftKey: true })).toBe(true);
    expect(blockTexts()).toEqual(["One", "Two"]);
  });
});
