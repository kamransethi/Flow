/** @jest-environment jsdom */
/** Spec 140: heading path and block lines the editor-context state file reports. */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import {
  collectEditorContext,
  headingPathAt,
} from "../../../webview/core/editorContext";

let editor: Editor;

function posOf(text: string): number {
  let found = -1;
  editor.state.doc.descendants((node, pos) => {
    if (found === -1 && node.isText && node.text?.includes(text)) {
      found = pos + node.text.indexOf(text);
    }
    return found === -1;
  });
  return found;
}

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
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [StarterKit],
    content:
      "<h1>Release notes</h1><p>Intro</p><h2>Highlights</h2><p>Ship it</p><h2>Fixes</h2><p>Bug</p>",
  });
});
afterEach(() => {
  editor.destroy();
  document.body.innerHTML = "";
});

describe("headingPathAt", () => {
  it("lists the headings in force, outermost first", () => {
    expect(headingPathAt(editor.state.doc, posOf("Ship it"))).toEqual([
      "Release notes",
      "Highlights",
    ]);
  });

  it("drops a sibling heading when a new one of the same level starts", () => {
    expect(headingPathAt(editor.state.doc, posOf("Bug"))).toEqual([
      "Release notes",
      "Fixes",
    ]);
  });

  it("is empty before the first heading", () => {
    expect(headingPathAt(editor.state.doc, 0)).toEqual([]);
  });
});

describe("collectEditorContext", () => {
  it("reports the block, its heading path and a line range", () => {
    editor.commands.setTextSelection(posOf("Ship it"));
    const c = collectEditorContext(editor);
    expect(c.headingPath).toEqual(["Release notes", "Highlights"]);
    expect(c.block).toBe("Ship it");
    expect(c.blockLines?.start).toBeGreaterThan(1);
    expect(c.blockLines!.end).toBeGreaterThanOrEqual(c.blockLines!.start);
    expect(c.selection).toBeUndefined();
  });

  it("reports a selection with its text", () => {
    const from = posOf("Ship");
    editor.commands.setTextSelection({ from, to: from + 4 });
    expect(collectEditorContext(editor).selection?.text).toBe("Ship");
  });
});
