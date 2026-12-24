/** @jest-environment jsdom */

/**
 * Regression test: a markdown paragraph whose only content is an image, e.g.
 *
 *   1.  Click 'Download Windows installer (64-bit)'.
 *
 *       ![screenshot](https://example.com/a.png)
 *
 * `@tiptap/extension-paragraph`'s `parseMarkdown` has a special case that
 * *unwraps* an image-only paragraph and returns the image token parsed as a
 * block element. That assumes the schema's `image` node is block-level (as in
 * `@tiptap/extension-image`). This project's `CustomImage` is deliberately
 * `inline: true, group: "inline"` (images live inside paragraphs), so the
 * unwrapped result is an **inline** node sitting where a block is required:
 *
 *   listItem > [paragraph, image]      ← `(paragraph | heading) block*` violated
 *
 * Consequences before the fix:
 *   - paste (`insertContent`) → `node.check()` inside TipTap's `insertContentAt`
 *     throws an uncaught `RangeError: Invalid content for node listItem`,
 *     killing the whole webview.
 *   - file open (`setContent`) → no throw, but a schema-invalid document is
 *     installed in editor state.
 *
 * See ParagraphMarkdownFix in src/webview/extensions/paragraphMarkdownFix.ts.
 */

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { ListItem, ListKit } from "@tiptap/extension-list";
import { CustomImage } from "../../../webview/extensions/customImage";
import { ParagraphMarkdownFix } from "../../../webview/extensions/paragraphMarkdownFix";

/** Mirrors the production schema pieces this bug depends on. */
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
        link: false,
      }),
      ...(withFix ? [ParagraphMarkdownFix] : []),
      Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
      ListKit.configure({ listItem: false }),
      ListItem.extend({ content: "(paragraph | heading) block*" }),
      CustomImage,
    ],
    content: "",
  });
}

const IN_LIST_ITEM = [
  "1.  Click 'Download Windows installer (64-bit)' for your selected version.",
  "    ",
  "    ![downloads page](https://example.com/win_installer.png)",
  "    ",
  "2.  Once downloaded, execute the installer.",
  "",
].join("\n");

const TOP_LEVEL = [
  "Intro text.",
  "",
  "![standalone](https://example.com/b.png)",
  "",
].join("\n");

function listItemChildTypes(editor: Editor): string[][] {
  const out: string[][] = [];
  editor.state.doc.descendants((node) => {
    if (node.type.name !== "listItem") return;
    const kids: string[] = [];
    node.forEach((child) => kids.push(child.type.name));
    out.push(kids);
  });
  return out;
}

function countImages(editor: Editor): number {
  let n = 0;
  editor.state.doc.descendants((node) => {
    if (node.type.name === "image") n += 1;
  });
  return n;
}

describe("image-only markdown paragraph (inline image schema)", () => {
  let editor: Editor;
  afterEach(() => editor?.destroy());

  test("pasting an image-only paragraph inside a list item does not throw", () => {
    editor = createEditor(true);

    expect(() =>
      editor.commands.insertContent(IN_LIST_ITEM, {
        contentType: "markdown",
      } as any),
    ).not.toThrow();

    expect(countImages(editor)).toBe(1);
  });

  test("the image stays wrapped in a paragraph inside the list item", () => {
    editor = createEditor(true);
    editor.commands.setContent(IN_LIST_ITEM, {
      contentType: "markdown",
    } as any);

    expect(listItemChildTypes(editor)).toEqual([
      ["paragraph", "paragraph"],
      ["paragraph"],
    ]);
  });

  test("the parsed list item satisfies the listItem content model", () => {
    editor = createEditor(true);
    editor.commands.setContent(IN_LIST_ITEM, {
      contentType: "markdown",
    } as any);

    const listItemType = editor.schema.nodes.listItem;
    let content: any = null;
    editor.state.doc.descendants((node) => {
      if (node.type === listItemType && content === null)
        content = node.content;
    });

    expect(content).not.toBeNull();
    expect(() => (listItemType as any).checkContent(content)).not.toThrow();
  });

  test("a top-level image-only paragraph is also wrapped, not bare", () => {
    editor = createEditor(true);
    editor.commands.setContent(TOP_LEVEL, { contentType: "markdown" } as any);

    const topLevelTypes: string[] = [];
    editor.state.doc.forEach((node) => topLevelTypes.push(node.type.name));

    expect(topLevelTypes).not.toContain("image");
    expect(countImages(editor)).toBe(1);
  });

  test("image-only paragraphs still round-trip back to markdown", () => {
    editor = createEditor(true);
    editor.commands.setContent(IN_LIST_ITEM, {
      contentType: "markdown",
    } as any);

    const md = (editor as any).getMarkdown() as string;
    expect(md).toContain(
      "![downloads page](https://example.com/win_installer.png)",
    );
  });

  test("unfixed Paragraph reproduces the schema violation", () => {
    editor = createEditor(false);

    expect(() =>
      editor.commands.insertContent(IN_LIST_ITEM, {
        contentType: "markdown",
      } as any),
    ).toThrow(/Invalid content for node listItem/);
  });
});
