/**
 * @jest-environment jsdom
 *
 * T-20: Backspace right after an autoformat gives back the typed characters,
 * even when a plugin appended a transaction (StarterKit's trailing paragraph);
 * Backspace at the start of a heading makes it a paragraph first.
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import {
  BackspaceKeymap,
  undoAutoformat,
} from "../../webview/extensions/backspaceKeymap";

let editor: Editor;

afterEach(() => {
  editor?.destroy();
  document.body.innerHTML = "";
});

function createEditor(html: string): Editor {
  return new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [StarterKit, BackspaceKeymap],
    content: html,
  });
}

/** Type through the input-rule pipeline, one character at a time. */
function typeText(text: string): void {
  for (const ch of text) {
    const { from, to } = editor.state.selection;
    const handled = editor.view.someProp("handleTextInput", (f) =>
      f(editor.view, from, to, ch, () =>
        editor.state.tr.insertText(ch, from, to),
      ),
    );
    if (!handled)
      editor.view.dispatch(editor.state.tr.insertText(ch, from, to));
  }
}

function pressBackspace(): boolean {
  const event = new KeyboardEvent("keydown", { key: "Backspace" });
  return (
    editor.view.someProp("handleKeyDown", (f) => f(editor.view, event)) ?? false
  );
}

function blocks(): string[] {
  const out: string[] = [];
  editor.state.doc.forEach((node) =>
    out.push(`${node.type.name}:${node.textContent}`),
  );
  return out;
}

describe("Backspace after an autoformat", () => {
  it("restores `# ` when the heading is the last block (trailing paragraph appended)", () => {
    editor = createEditor("<p>Start</p><p></p>");
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    typeText("# ");
    expect(blocks()).toEqual(["paragraph:Start", "heading:", "paragraph:"]);
    // TipTap's own record was wiped by the appended trailing paragraph.
    expect(editor.can().undoInputRule()).toBe(false);

    expect(pressBackspace()).toBe(true);
    expect(blocks()).toEqual(["paragraph:Start", "paragraph:# "]);
    expect(editor.state.selection.$from.parent.textContent).toBe("# ");
  });

  it("restores `# ` in the middle of a document", () => {
    editor = createEditor("<p>Start</p><p></p><p>End</p>");
    editor.commands.setTextSelection(8);
    typeText("# ");
    expect(blocks()[1]).toBe("heading:");

    expect(pressBackspace()).toBe(true);
    expect(blocks()).toEqual([
      "paragraph:Start",
      "paragraph:# ",
      "paragraph:End",
    ]);
  });

  it("forgets the autoformat once the caret moves", () => {
    editor = createEditor("<p>Start</p><p></p><p>End</p>");
    editor.commands.setTextSelection(8);
    typeText("# ");
    editor.commands.setTextSelection(3);
    expect(undoAutoformat(editor.state)).toBeNull();
  });

  it("forgets the autoformat once more text is typed", () => {
    editor = createEditor("<p>Start</p><p></p><p>End</p>");
    editor.commands.setTextSelection(8);
    typeText("# T");
    expect(undoAutoformat(editor.state)).toBeNull();
  });
});

describe("Backspace at the start of a heading", () => {
  it("turns the heading into a paragraph instead of merging it", () => {
    editor = createEditor("<p>Previous</p><h2>Title</h2><p>After</p>");
    editor.commands.setTextSelection(11);
    expect(editor.state.selection.$from.parent.type.name).toBe("heading");

    expect(pressBackspace()).toBe(true);
    expect(blocks()).toEqual([
      "paragraph:Previous",
      "paragraph:Title",
      "paragraph:After",
    ]);
  });

  it("leaves Backspace inside a heading to the default handlers", () => {
    editor = createEditor("<p>Previous</p><h2>Title</h2>");
    editor.commands.setTextSelection(13);
    expect(pressBackspace()).toBe(false);
    expect(blocks()[1]).toBe("heading:Title");
  });
});
