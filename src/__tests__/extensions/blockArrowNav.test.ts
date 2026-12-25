/**
 * @jest-environment jsdom
 *
 * T-11: an arrow key at the edge of a block selects a neighbouring block that
 * shows no editable text (Mermaid, custom filter blocks, drawings) as a node, instead
 * of moving an invisible caret into its hidden source.
 *
 * Code blocks stand in for those blocks here, through the `isOpaque` test.
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { NodeSelection } from "@tiptap/pm/state";
import {
  opaqueBlockArrowTarget,
  type OpaqueBlockTest,
} from "../../webview/extensions/blockArrowNav";

let editor: Editor;

afterEach(() => {
  editor?.destroy();
  document.body.innerHTML = "";
});

function createEditor(html: string): Editor {
  return new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [StarterKit.configure({ trailingNode: false })],
    content: html,
  });
}

const codeIsOpaque: OpaqueBlockTest = (node) => node.type.name === "codeBlock";
const nothingOpaque: OpaqueBlockTest = () => false;

/** Positions of the top-level blocks. */
function blockPositions(): number[] {
  const out: number[] = [];
  editor.state.doc.forEach((_node, offset) => out.push(offset));
  return out;
}

function selectBlock(pos: number): void {
  editor.view.dispatch(
    editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)),
  );
}

describe("opaqueBlockArrowTarget", () => {
  const html = "<p>Above</p><pre><code>graph</code></pre><p>Below</p>";

  it("selects the opaque block below a caret at the end of its line", () => {
    editor = createEditor(html);
    editor.commands.setTextSelection(6);
    const [, codePos] = blockPositions();
    for (const dir of ["down", "right"] as const) {
      const target = opaqueBlockArrowTarget(
        editor.state,
        dir,
        true,
        codeIsOpaque,
      );
      expect(target).toBeInstanceOf(NodeSelection);
      expect(target?.from).toBe(codePos);
    }
  });

  it("selects the opaque block above a caret at the start of its line", () => {
    editor = createEditor(html);
    const [, codePos, belowPos] = blockPositions();
    editor.commands.setTextSelection(belowPos + 1);
    for (const dir of ["up", "left"] as const) {
      const target = opaqueBlockArrowTarget(
        editor.state,
        dir,
        true,
        codeIsOpaque,
      );
      expect(target?.from).toBe(codePos);
    }
  });

  it("leaves the key alone when the caret is not at the edge", () => {
    editor = createEditor(html);
    editor.commands.setTextSelection(3);
    expect(
      opaqueBlockArrowTarget(editor.state, "down", false, codeIsOpaque),
    ).toBeNull();
  });

  it("leaves the key alone when the neighbour shows its text", () => {
    editor = createEditor(html);
    editor.commands.setTextSelection(6);
    expect(
      opaqueBlockArrowTarget(editor.state, "down", true, nothingOpaque),
    ).toBeNull();
  });

  it("leaves the key alone for a non-empty text selection", () => {
    editor = createEditor(html);
    editor.commands.setTextSelection({ from: 2, to: 6 });
    expect(
      opaqueBlockArrowTarget(editor.state, "down", true, codeIsOpaque),
    ).toBeNull();
  });

  it("steps from one selected opaque block to the next", () => {
    editor = createEditor(
      "<pre><code>one</code></pre><pre><code>two</code></pre>",
    );
    const [first, second] = blockPositions();
    selectBlock(first);
    expect(
      opaqueBlockArrowTarget(editor.state, "down", false, codeIsOpaque)?.from,
    ).toBe(second);
    selectBlock(second);
    expect(
      opaqueBlockArrowTarget(editor.state, "up", false, codeIsOpaque)?.from,
    ).toBe(first);
  });

  it("leaves the first block's ArrowUp to the gap cursor", () => {
    editor = createEditor("<pre><code>one</code></pre><p>Below</p>");
    selectBlock(0);
    expect(
      opaqueBlockArrowTarget(editor.state, "up", true, codeIsOpaque),
    ).toBeNull();
  });
});
