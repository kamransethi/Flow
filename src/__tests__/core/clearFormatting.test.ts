/**
 * @jest-environment jsdom
 *
 * Spec 136, criteria 5-6: "Clear formatting" removes marks only. Turning a
 * block into a paragraph stays the job of `paragraph.set`.
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { getCommandMeta } from "../../shared/editorCommandMeta";
import "../../webview/core/builtinCommands";
import { runEditorCommand } from "../../webview/core/editorCommands";

let editor: Editor;

function create(html: string): Editor {
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [StarterKit],
    content: html,
  });
  return editor;
}

afterEach(() => {
  editor?.destroy();
  document.body.innerHTML = "";
});

function marksIn(): string[] {
  const names = new Set<string>();
  editor.state.doc.descendants((node) => {
    node.marks.forEach((m) => names.add(m.type.name));
  });
  return [...names];
}

function blockTypes(): string[] {
  const types: string[] = [];
  editor.state.doc.forEach((node) => types.push(node.type.name));
  // StarterKit appends an empty trailing paragraph after a non-text last block.
  const last = editor.state.doc.lastChild;
  if (types.length > 1 && last?.type.name === "paragraph" && !last.content.size)
    types.pop();
  return types;
}

describe("format.clear metadata", () => {
  it("keeps its label and says marks only", () => {
    const meta = getCommandMeta("format.clear");
    expect(meta?.label).toBe("Clear formatting");
    expect(meta?.description).toMatch(/marks/i);
    expect(meta?.description).not.toMatch(/paragraph|block/i);
  });
});

describe("format.clear command", () => {
  it("removes every mark from the selection", () => {
    create("<p><strong>bo</strong><em>ld</em> <code>code</code></p>");
    editor.commands.selectAll();
    runEditorCommand("format.clear", editor);
    expect(marksIn()).toEqual([]);
    expect(editor.getText()).toBe("bold code");
  });

  it("leaves a heading a heading", () => {
    create("<h2><strong>Title</strong></h2><p>Body</p>");
    editor.commands.setTextSelection({ from: 1, to: 6 });
    runEditorCommand("format.clear", editor);
    expect(blockTypes()).toEqual(["heading", "paragraph"]);
    expect(marksIn()).toEqual([]);
  });

  it("leaves a list item in its list", () => {
    create("<ul><li><p><em>one</em></p></li></ul>");
    editor.commands.selectAll();
    runEditorCommand("format.clear", editor);
    expect(blockTypes()).toEqual(["bulletList"]);
    expect(marksIn()).toEqual([]);
  });

  it("leaves a blockquote a blockquote", () => {
    create("<blockquote><p><u>quoted</u></p></blockquote>");
    editor.commands.selectAll();
    runEditorCommand("format.clear", editor);
    expect(blockTypes()).toEqual(["blockquote"]);
    expect(marksIn()).toEqual([]);
  });
});

describe("paragraph.set (Turn into paragraph)", () => {
  it("turns a heading into a paragraph", () => {
    create("<h1>Title</h1>");
    editor.commands.setTextSelection(2);
    runEditorCommand("paragraph.set", editor);
    expect(blockTypes()).toEqual(["paragraph"]);
  });
});
