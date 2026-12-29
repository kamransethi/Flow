/**
 * @jest-environment jsdom
 *
 * Behaviour of the commands added for the block handle, selection bar and
 * Export menu, run against a real TipTap editor.
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { NodeSelection } from "@tiptap/pm/state";
import { MessageType } from "../../shared/messageTypes";
import { onExtensionEvent } from "../../webview/core/extensionEventBus";
import { runEditorCommand } from "../../webview/core/editorCommands";
import { runBlockMenuCommand } from "../../webview/core/blockMenu";
import "../../webview/core/builtinCommands";

let editor: Editor;
let posted: Array<Record<string, unknown>>;
let writeText: jest.Mock;

function createEditor(html: string): Editor {
  return new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [StarterKit],
    content: html,
  });
}

/** Position of the first occurrence of `text`, plus an offset into it. */
function posOf(text: string, offset = 0): number {
  let found = -1;
  editor.state.doc.descendants((node, pos) => {
    if (found === -1 && node.isText && node.text?.includes(text)) {
      found = pos + (node.text.indexOf(text) ?? 0) + offset;
    }
    return found === -1;
  });
  return found;
}

function blockTexts(): string[] {
  const texts: string[] = [];
  editor.state.doc.forEach((node) => texts.push(node.textContent));
  return texts;
}

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

beforeEach(() => {
  posted = [];
  writeText = jest.fn().mockResolvedValue(undefined);
  (window as unknown as { vscode: unknown }).vscode = {
    postMessage: (msg: Record<string, unknown>) => posted.push(msg),
  };
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
});

afterEach(() => {
  editor?.destroy();
  document.body.innerHTML = "";
});

describe("block.duplicate", () => {
  it("copies the block under itself and moves the cursor into the copy", () => {
    editor = createEditor("<p>One</p><h2>Two</h2><p>Three</p>");
    editor.commands.setTextSelection(posOf("Two", 1));

    runEditorCommand("block.duplicate", editor);

    expect(blockTexts()).toEqual(["One", "Two", "Two", "Three"]);
    expect(editor.state.doc.child(2).type.name).toBe("heading");
    expect(editor.state.doc.child(2).attrs.level).toBe(2);
    expect(editor.state.selection.$from.index(0)).toBe(2);
  });

  it("duplicates the whole list when the cursor is in a list item", () => {
    editor = createEditor("<ul><li><p>a</p></li><li><p>b</p></li></ul>");
    editor.commands.setTextSelection(posOf("b"));

    runEditorCommand("block.duplicate", editor);

    expect(editor.state.doc.child(0).type.name).toBe("bulletList");
    expect(editor.state.doc.child(1).type.name).toBe("bulletList");
    expect(editor.state.doc.child(1).textContent).toBe("ab");
  });
});

describe("block.moveUp / block.moveDown", () => {
  it("moves the block above its previous sibling, keeping the cursor in it", () => {
    editor = createEditor("<p>One</p><h2>Two</h2><p>Three</p>");
    editor.commands.setTextSelection(posOf("Two", 2));

    runEditorCommand("block.moveUp", editor);

    expect(blockTexts()).toEqual(["Two", "One", "Three"]);
    expect(editor.state.doc.child(0).type.name).toBe("heading");
    const { $from } = editor.state.selection;
    expect($from.index(0)).toBe(0);
    expect($from.parentOffset).toBe(2);
  });

  it("moves the block below its next sibling, keeping the cursor in it", () => {
    editor = createEditor("<p>One</p><p>Two</p><p>Three</p>");
    editor.commands.setTextSelection({
      from: posOf("Two", 1),
      to: posOf("Two", 3),
    });

    runEditorCommand("block.moveDown", editor);

    expect(blockTexts()).toEqual(["One", "Three", "Two"]);
    const { from, to } = editor.state.selection;
    expect(editor.state.doc.textBetween(from, to)).toBe("wo");
  });

  it("moves a whole list when the cursor is in a list item", () => {
    editor = createEditor(
      "<p>Top</p><ul><li><p>a</p></li><li><p>b</p></li></ul>",
    );
    editor.commands.setTextSelection(posOf("b"));

    runEditorCommand("block.moveUp", editor);

    expect(editor.state.doc.child(0).type.name).toBe("bulletList");
    // StarterKit may append a trailing empty paragraph after the moved blocks.
    expect(blockTexts().slice(0, 2)).toEqual(["ab", "Top"]);
    expect(editor.state.selection.$from.parent.textContent).toBe("b");
  });

  it("keeps a selected leaf block selected after moving it", () => {
    editor = createEditor("<p>One</p><hr><p>Two</p>");
    editor.commands.setNodeSelection(editor.state.doc.child(0).nodeSize);

    runEditorCommand("block.moveDown", editor);

    expect(editor.state.doc.child(2).type.name).toBe("horizontalRule");
    expect(editor.state.selection.$from.index(0)).toBe(2);
    const { selection } = editor.state;
    expect(selection).toBeInstanceOf(NodeSelection);
    expect((selection as NodeSelection).node.type.name).toBe("horizontalRule");
  });

  it("is a no-op at the document edges", () => {
    editor = createEditor("<p>One</p><p>Two</p>");
    editor.commands.setTextSelection(posOf("One", 1));
    const before = editor.state.doc;

    runEditorCommand("block.moveUp", editor);
    expect(editor.state.doc.eq(before)).toBe(true);

    editor.commands.setTextSelection(posOf("Two", 1));
    runEditorCommand("block.moveDown", editor);
    expect(editor.state.doc.eq(before)).toBe(true);
    expect(editor.state.selection.$from.parentOffset).toBe(1);
  });
});

describe("block.delete", () => {
  it("removes only the block under the cursor", () => {
    editor = createEditor("<p>One</p><p>Two</p><p>Three</p>");
    editor.commands.setTextSelection(posOf("Two"));

    runEditorCommand("block.delete", editor);

    expect(blockTexts()).toEqual(["One", "Three"]);
  });

  it("leaves a valid empty paragraph when the last block is deleted", () => {
    editor = createEditor("<p>Only</p>");
    editor.commands.setTextSelection(posOf("Only"));

    runEditorCommand("block.delete", editor);

    expect(editor.state.doc.childCount).toBe(1);
    expect(editor.state.doc.child(0).type.name).toBe("paragraph");
    expect(editor.state.doc.textContent).toBe("");
  });

  it("deletes a selected leaf block such as a divider", () => {
    editor = createEditor("<p>One</p><hr><p>Two</p>");
    editor.commands.setNodeSelection(editor.state.doc.child(0).nodeSize);

    runEditorCommand("block.delete", editor);

    expect(blockTexts()).toEqual(["One", "Two"]);
  });
});

describe("block.copyLink", () => {
  it("links a heading by its slug", async () => {
    editor = createEditor("<h1>Getting started</h1><p>Body</p>");
    editor.commands.setTextSelection(posOf("Getting"));

    runEditorCommand("block.copyLink", editor);
    await flush();

    expect(writeText).toHaveBeenCalledWith("#getting-started");
  });

  it("numbers repeated heading titles in document order", async () => {
    editor = createEditor("<h2>Setup</h2><h2>Setup</h2><h2>Setup</h2>");
    editor.commands.setTextSelection(editor.state.doc.child(0).nodeSize + 1);

    runEditorCommand("block.copyLink", editor);
    await flush();

    expect(writeText).toHaveBeenCalledWith("#setup-1");
  });

  it("uses a text fragment for other blocks", async () => {
    editor = createEditor("<h1>Title</h1><p>Hello, well-known world</p>");
    editor.commands.setTextSelection(posOf("Hello"));

    runEditorCommand("block.copyLink", editor);
    await flush();

    expect(writeText).toHaveBeenCalledWith(
      "#:~:text=Hello%2C%20well%2Dknown%20world",
    );
  });

  it("links long blocks by their first and last words", async () => {
    const words = Array.from({ length: 30 }, (_, i) => `w${i}`);
    editor = createEditor(`<p>${words.join(" ")}</p>`);
    editor.commands.setTextSelection(posOf("w0"));

    runEditorCommand("block.copyLink", editor);
    await flush();

    expect(writeText).toHaveBeenCalledWith(
      `#:~:text=${words.slice(0, 6).join("%20")},${words.slice(-6).join("%20")}`,
    );
  });

  it("tells the user when the block has no text to link", async () => {
    editor = createEditor("<p>One</p><hr>");
    editor.commands.setNodeSelection(editor.state.doc.child(0).nodeSize);

    runEditorCommand("block.copyLink", editor);
    await flush();

    expect(writeText).not.toHaveBeenCalled();
    expect(posted).toContainEqual(
      expect.objectContaining({
        type: MessageType.SHOW_STATUS,
        message: "This block has no text to link to",
      }),
    );
  });

  it("confirms a successful copy", async () => {
    editor = createEditor("<p>Hello</p>");
    editor.commands.setTextSelection(posOf("Hello"));

    runEditorCommand("block.copyLink", editor);
    await flush();

    expect(posted).toContainEqual(
      expect.objectContaining({
        type: MessageType.SHOW_STATUS,
        message: "Copied link to block",
      }),
    );
  });
});

describe("format.clear", () => {
  it("removes marks and keeps the block type (spec 136)", () => {
    editor = createEditor("<h2><strong>Loud</strong> <em>words</em></h2>");
    editor.commands.selectAll();

    runEditorCommand("format.clear", editor);

    const block = editor.state.doc.child(0);
    expect(block.type.name).toBe("heading");
    expect(block.textContent).toBe("Loud words");
    expect(JSON.stringify(editor.getJSON())).not.toContain('"marks"');
  });
});

describe("insert commands at a slash range", () => {
  it("wikiLink.insert replaces the slash text with an opening [[", () => {
    editor = createEditor("<p>/wiki</p>");

    runBlockMenuCommand(editor, "wikiLink.insert", {
      range: { from: 1, to: 6 },
    });

    expect(editor.state.doc.textContent).toBe("[[");
  });

  it("paragraph.set removes the slash text and converts the block", () => {
    editor = createEditor("<h1>/para</h1>");

    runBlockMenuCommand(editor, "paragraph.set", { range: { from: 1, to: 6 } });

    expect(editor.state.doc.child(0).type.name).toBe("paragraph");
    expect(editor.state.doc.textContent).toBe("");
  });
});

describe("export commands", () => {
  it("emit the existing export events", () => {
    editor = createEditor("<p>Doc</p>");
    const exported = jest.fn();
    const offExport = onExtensionEvent("exportDocument", exported);

    runEditorCommand("export.word", editor);
    runEditorCommand("export.pdf", editor);
    offExport();

    expect(exported.mock.calls).toEqual([
      [{ format: "docx" }],
      [{ format: "pdf" }],
    ]);
  });
});
