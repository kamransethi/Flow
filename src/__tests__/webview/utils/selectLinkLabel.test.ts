/** @jest-environment jsdom */
/**
 * Clicking a broken outgoing link in the Links tab selects the visible text of
 * that link in the editor; repeated clicks walk through its occurrences.
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { WikilinkNode } from "../../../webview/extensions/WikilinkNode";
import { selectLinkLabel } from "../../../webview/utils/selectLinkLabel";

let editor: Editor;

function selected(): string {
  const { from, to } = editor.state.selection;
  return editor.state.doc.textBetween(from, to, "", "￼");
}

beforeEach(() => {
  document.body.innerHTML = '<div id="editor"></div>';
  editor = new Editor({
    element: document.getElementById("editor") as HTMLElement,
    extensions: [StarterKit, WikilinkNode],
    content:
      "<h1>Title</h1>" +
      '<p>Intro <a href="./ok.md">fine</a></p>' +
      '<p>See <a href="./gone.md">first one</a> link</p>' +
      '<p>And <a href="./gone.md#part">again</a> here</p>' +
      '<p>Go to <span data-wikilink data-wikilink-id="Nowhere"></span> now</p>',
  });
});

afterEach(() => editor.destroy());

describe("selectLinkLabel", () => {
  it("selects the whole label of a markdown link", () => {
    expect(
      selectLinkLabel(editor, { rawHref: "./gone.md", linkType: "markdown" }),
    ).toBe(true);
    expect(selected()).toBe("first one");
  });

  it("moves to the next occurrence on each click and wraps", () => {
    const row = { rawHref: "./gone.md", linkType: "markdown" } as const;
    selectLinkLabel(editor, row);
    expect(selected()).toBe("first one");
    selectLinkLabel(editor, row);
    expect(selected()).toBe("again");
    selectLinkLabel(editor, row);
    expect(selected()).toBe("first one");
  });

  it("selects a wikilink by its note name", () => {
    expect(
      selectLinkLabel(editor, { rawHref: "nowhere", linkType: "wikilink" }),
    ).toBe(true);
    const { from, to } = editor.state.selection;
    expect(editor.state.doc.nodeAt(from)?.type.name).toBe("wikilink");
    expect(to - from).toBe(1);
  });

  it("does nothing when the note holds no such link", () => {
    const before = editor.state.selection.from;
    expect(
      selectLinkLabel(editor, { rawHref: "./nope.md", linkType: "markdown" }),
    ).toBe(false);
    expect(editor.state.selection.from).toBe(before);
  });
});
