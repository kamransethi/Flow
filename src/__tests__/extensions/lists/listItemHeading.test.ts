/** @jest-environment jsdom */

/**
 * Regression test: a list item whose only content is a heading (no leading
 * paragraph), e.g. `- ## Title`, is valid CommonMark and parses that way via
 * @tiptap/extension-list's markdown importer. But its default ListItem
 * content model (`paragraph block*`) requires the first child to be a
 * paragraph, so ProseMirror's schema rejects the resulting node the moment
 * anything touches that part of the doc (e.g. inserting the frontmatter atom
 * at the top on content sync), throwing
 * `RangeError: Invalid content for node listItem` and corrupting the editor.
 *
 * See listItemWithHeading.ts. TipTap 3.32 itself turns the heading into a
 * paragraph (the `##` is lost on save); the override keeps it.
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { BulletList, ListItem, ListKit } from "@tiptap/extension-list";
import { listItemWithHeading } from "../../../webview/extensions/listItemWithHeading";

function createEditor(withFix: boolean): Editor {
  const element = document.createElement("div");
  document.body.appendChild(element);

  return new Editor({
    element,
    extensions: [
      StarterKit.configure({
        bulletList: false,
        orderedList: false,
        listItem: false,
        listKeymap: false,
      }),
      Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
      BulletList,
      ListKit.configure({ bulletList: false, listItem: false }),
      withFix ? listItemWithHeading() : ListItem,
    ],
    content: "",
  });
}

describe("List item containing only a heading (e.g. `- ## Title`)", () => {
  const md = ["- ## **V5.8.10:**", "", "Referenced in section 1.5"].join("\n");
  let editor: Editor;

  afterEach(() => editor?.destroy());

  test("markdown parses the heading as the listItem's sole child", () => {
    editor = createEditor(true);
    editor.commands.setContent(md, { contentType: "markdown" } as any);

    const listItem = editor.schema.nodes.listItem;
    let content: any = null;
    editor.state.doc.descendants((node) => {
      if (node.type === listItem) content = node.content;
    });

    expect(content).not.toBeNull();
    expect(content.firstChild.type.name).toBe("heading");
  });

  test("stock ListItem turns the heading into a paragraph (the ## would be lost)", () => {
    editor = createEditor(false);
    editor.commands.setContent(md, { contentType: "markdown" } as any);

    const listItem = editor.schema.nodes.listItem;
    let content: any = null;
    editor.state.doc.descendants((node) => {
      if (node.type === listItem) content = node.content;
    });

    expect(content.firstChild.type.name).toBe("paragraph");
  });

  test("with the content-model fix, checkContent accepts a leading heading", () => {
    editor = createEditor(true);
    editor.commands.setContent(md, { contentType: "markdown" } as any);

    const listItem = editor.schema.nodes.listItem;
    let content: any = null;
    editor.state.doc.descendants((node) => {
      if (node.type === listItem) content = node.content;
    });

    expect(() => (listItem as any).checkContent(content)).not.toThrow();
  });
});
