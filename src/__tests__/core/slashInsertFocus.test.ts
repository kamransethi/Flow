/** @jest-environment jsdom */
/**
 * Spec 252: focus/selection after a slash diagram/fence insert.
 *
 * RC 2026.12.2902 P1: slash-insert Mermaid left the selection inside the
 * diagram node, whose card NodeView has no editable contentDOM, so the DOM
 * selection collapsed to the document top and typing corrupted the H1.
 * These journey tests run the real commands through the slash dispatcher on
 * the production extension set and assert where focus/selection land and
 * where typed text ends up.
 */
import type { Editor } from "@tiptap/core";
import { buildPanelsTestEditor } from "../extensions/panels/testEditorHelper";
import { setMarkdownContentWithoutHistory } from "../../webview/core/editorExtensions";
import { runBlockMenuCommand } from "../../webview/core/blockMenu";
import type { EditorCommandId } from "../../webview/core/editorCommands";
import "../../webview/core/builtinCommands";

const EXTENSIONS = [
  "bulletList",
  "orderedList",
  "listItem",
  "codeBlock",
  "mermaid",
  "d2",
  "dot",
  "ofk",
  "linkedContent",
  "linkedContentTable",
];

beforeAll(() => {
  const empty = {
    length: 0,
    item: () => null,
    [Symbol.iterator]: [][Symbol.iterator],
  };
  Range.prototype.getClientRects = () => empty as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
});

let editor: Editor | undefined;
let element: HTMLElement | undefined;

afterEach(() => {
  editor?.destroy();
  editor = undefined;
  element?.remove();
  element = undefined;
  document.body.innerHTML = "";
});

function mount(markdown: string): Editor {
  element = document.createElement("div");
  document.body.appendChild(element);
  editor = buildPanelsTestEditor(EXTENSIONS, { element });
  setMarkdownContentWithoutHistory(editor, markdown);
  return editor;
}

/** Type `/query` in its own paragraph, then choose the command (slash journey). */
function slashInsert(id: EditorCommandId, following = ""): Editor {
  const ed = mount(
    `# Mermaid Typing\n\nType the diagram below this line.\n\n/query\n${following}`,
  );
  let range: { from: number; to: number } | null = null;
  ed.state.doc.descendants((node, pos) => {
    if (range) return false;
    if (node.isText && node.text?.includes("/query")) {
      const offset = node.text.indexOf("/query");
      range = { from: pos + offset, to: pos + offset + "/query".length };
      return false;
    }
    return true;
  });
  if (!range) throw new Error("slash trigger not found");
  ed.commands.focus();
  ed.commands.setTextSelection(range.to);
  runBlockMenuCommand(ed, id, { range });
  return ed;
}

function headingText(ed: Editor): string {
  return ed.state.doc.firstChild?.textContent ?? "";
}

function topBlocks(
  ed: Editor,
): Array<{ pos: number; type: string; text: string }> {
  const blocks: Array<{ pos: number; type: string; text: string }> = [];
  ed.state.doc.forEach((node, pos) => {
    blocks.push({ pos, type: node.type.name, text: node.textContent });
  });
  return blocks;
}

describe("text diagram inserts open the inline source editor (AC-001)", () => {
  it.each([
    ["mermaid.flowchart", "mermaid", "graph TD\n  A[Website] --> B[Review]"],
    ["ofk.architecture", "ofk", "view main {\n  a -> b\n}"],
    ["d2.insert", "d2", "x -> y"],
    ["dot.insert", "dot", "digraph G {\n  x -> y;\n}"],
  ] as const)(
    "%s focuses the source textarea with the template selected; typing edits only the diagram",
    (id, nodeType, source) => {
      const ed = slashInsert(id);

      const textarea = document.activeElement as HTMLTextAreaElement;
      expect(textarea.tagName).toBe("TEXTAREA");
      expect(textarea.getAttribute("aria-label")).toMatch(/source/i);
      expect(textarea.selectionStart).toBe(0);
      expect(textarea.selectionEnd).toBe(textarea.value.length);
      expect(textarea.value.length).toBeGreaterThan(0);

      // The ProseMirror selection itself is safe: in the paragraph after the
      // diagram, never inside the card node or at the document top.
      const blocks = topBlocks(ed);
      const diagram = blocks.find((b) => b.type === nodeType);
      expect(diagram).toBeDefined();
      expect(ed.state.selection.$from.parent.type.name).toBe("paragraph");
      expect(ed.state.selection.from).toBeGreaterThan(diagram?.pos ?? 0);

      // Type a replacement source and apply it.
      textarea.value = source;
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
      const apply = Array.from(document.querySelectorAll("button")).find(
        (b) => b.textContent === "Apply to note",
      );
      expect(apply).toBeDefined();
      apply?.click();

      expect(headingText(ed)).toBe("Mermaid Typing");
      const after = topBlocks(ed).find((b) => b.type === nodeType);
      expect(after?.text).toBe(source);
      expect(ed.state.doc.textContent).not.toContain("/query");
    },
  );
});

describe("linked-content fence inserts land after the block (AC-002)", () => {
  it.each([
    "drawing.insert",
    "bpmn.insert",
    "dmn.insert",
    "form.insert",
    "drawio.insert",
  ] as const)(
    "%s leaves the cursor after the block; typing does not touch the H1",
    (id) => {
      const ed = slashInsert(id);
      const blocks = topBlocks(ed);
      const inserted = blocks[2];
      expect(inserted).toBeDefined();
      expect(["linkedContent", "codeBlock"]).toContain(inserted?.type);

      const { selection } = ed.state;
      // Never inside a card node, never at the document top.
      expect(selection.$from.parent.type.name).not.toBe("linkedContent");
      expect(selection.from).toBeGreaterThan(blocks[0]?.pos ?? 0);
      if (inserted?.type === "linkedContent") {
        expect(selection.$from.parent.type.name).toBe("paragraph");
        expect(selection.from).toBeGreaterThan(inserted.pos);
      }

      ed.commands.insertContent("Typed after insert");
      expect(headingText(ed)).toBe("Mermaid Typing");
      expect(ed.state.doc.textContent).toContain("Typed after insert");
      expect(ed.state.doc.textContent).not.toContain("/query");
    },
  );

  it("mid-document insert lands in a new empty paragraph, not inside the following block", () => {
    const ed = slashInsert("drawing.insert", "\nKeep me\n");
    const blocks = topBlocks(ed);
    expect(blocks.map((b) => b.type)).toEqual([
      "heading",
      "paragraph",
      "linkedContent",
      "paragraph",
      "paragraph",
    ]);
    expect(blocks[3]?.text).toBe("");
    expect(blocks[4]?.text).toBe("Keep me");
    expect(ed.state.selection.$from.parent.type.name).toBe("paragraph");
    expect(ed.state.selection.from).toBe((blocks[3]?.pos ?? 0) + 1);

    ed.commands.insertContent("Between");
    expect(headingText(ed)).toBe("Mermaid Typing");
    expect(topBlocks(ed)[4]?.text).toBe("Keep me");
  });
});

describe("editable inserts keep their landing spot (AC-003)", () => {
  it.each([
    ["codeBlock.insertPlain", "codeBlock"],
    ["toc.insert", "codeBlock"],
    ["callout.note", "paragraph"],
    ["table.insertDefault", "paragraph"],
  ] as const)(
    "%s leaves the cursor inside the inserted content",
    (id, parent) => {
      const ed = slashInsert(id);
      expect(ed.state.selection.$from.parent.type.name).toBe(parent);
      expect(ed.state.selection.from).toBeGreaterThan(16);
      ed.commands.insertContent("Typed inside");
      expect(headingText(ed)).toBe("Mermaid Typing");
    },
  );
});

describe("insert is one undo step and nests safely", () => {
  it("one undo removes a mid-document diagram and its landing paragraph", () => {
    const ed = slashInsert("drawing.insert", "\nKeep me\n");
    expect(topBlocks(ed).map((b) => b.type)).toContain("linkedContent");
    ed.commands.undo();
    expect(topBlocks(ed).map((b) => b.type)).not.toContain("linkedContent");
    expect(headingText(ed)).toBe("Mermaid Typing");
    expect(ed.state.doc.textContent).toContain("Keep me");
  });

  it("slash insert inside a list item still opens the source editor", () => {
    const ed = mount("# Title\n\n- item one\n- /query\n- item three\n");
    let range: { from: number; to: number } | null = null;
    ed.state.doc.descendants((node, pos) => {
      if (range) return false;
      if (node.isText && node.text?.includes("/query")) {
        const offset = node.text.indexOf("/query");
        range = { from: pos + offset, to: pos + offset + "/query".length };
        return false;
      }
      return true;
    });
    if (!range) throw new Error("slash trigger not found");
    ed.commands.focus();
    ed.commands.setTextSelection(range.to);
    runBlockMenuCommand(ed, "mermaid.flowchart", { range });
    expect(document.activeElement?.tagName).toBe("TEXTAREA");
    expect(ed.state.selection.$from.parent.type.name).not.toBe("mermaid");
    expect(headingText(ed)).toBe("Title");
  });
});
