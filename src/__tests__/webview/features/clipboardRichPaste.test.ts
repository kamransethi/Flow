/** @jest-environment jsdom */

/**
 * Paste rules from review §9.5 / T-15: Google Docs wrapper, Word lists,
 * literal plain text, TSV → table, and code copied from VS Code.
 */

jest.mock("../../../webview/utils/vscodeApi", () => ({
  getVscodeApi: () => ({ postMessage: jest.fn() }),
}));

import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import {
  ObsidianCommentBlock,
  ObsidianCommentInline,
} from "../../../webview/extensions/obsidianComment";
import { TableKit } from "@tiptap/extension-table";
import { setupClipboardHandlers } from "../../../webview/features/image/clipboardHandling";

let editor: Editor;
let teardown: () => void;

function paste(data: Record<string, string>): Event {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      getData: (type: string) => data[type] ?? "",
      items: Object.keys(data).map((type) => ({ type, kind: "string" })),
      files: [],
      types: Object.keys(data),
    },
  });
  editor.view.dom.dispatchEvent(event);
  return event;
}

function setup(content = "<p></p>", extra: "table" | "none" = "none"): void {
  const element = document.createElement("div");
  document.body.appendChild(element);
  editor = new Editor({
    element,
    extensions: [
      StarterKit,
      Markdown,
      ObsidianCommentInline,
      ObsidianCommentBlock,
      ...(extra === "table" ? [TableKit] : []),
    ],
    content,
  });
  teardown = setupClipboardHandlers(() => editor);
}

afterEach(() => {
  teardown();
  editor.destroy();
  document.body.innerHTML = "";
});

const GOOGLE_DOCS_HTML =
  '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1a2b3c4d-7fff-1234-abcd-0123456789ab">' +
  '<p dir="ltr" style="line-height:1.38;margin-top:0pt;margin-bottom:0pt;"><span style="font-size:11pt;font-family:Arial,sans-serif;font-weight:400;">Plain then </span>' +
  '<span style="font-size:11pt;font-family:Arial,sans-serif;font-weight:700;">bold</span>' +
  '<span style="font-size:11pt;font-family:Arial,sans-serif;font-weight:400;"> and </span>' +
  '<span style="font-size:11pt;font-family:Arial,sans-serif;font-weight:400;font-style:italic;">italic</span>' +
  '<span style="font-size:11pt;font-family:Arial,sans-serif;font-weight:400;"> with a </span>' +
  '<a href="https://example.com" style="text-decoration:none;"><span style="font-size:11pt;color:#1155cc;text-decoration:underline;">link</span></a></p>' +
  '<ul style="margin-top:0;margin-bottom:0;padding-inline-start:48px;">' +
  '<li dir="ltr" style="list-style-type:disc;" aria-level="1"><p dir="ltr" role="presentation"><span style="font-weight:400;">First</span></p></li>' +
  '<li dir="ltr" style="list-style-type:disc;" aria-level="1"><p dir="ltr" role="presentation"><span style="font-weight:400;">Second</span></p></li>' +
  "</ul></b>";

describe("paste from Google Docs", () => {
  it("drops the internal wrapper and keeps real formatting", () => {
    setup();
    const event = paste({
      "text/html": GOOGLE_DOCS_HTML,
      "text/plain": "Plain then bold and italic with a link\n\nFirst\nSecond",
    });

    expect(event.defaultPrevented).toBe(true);
    const html = editor.getHTML();
    expect(editor.state.doc.textContent).not.toContain("**");
    expect(html).toMatch(/<strong>bold<\/strong>/);
    expect(html).toMatch(/<em>italic<\/em>/);
    expect(html).toContain('href="https://example.com"');
    expect(html).not.toMatch(/<strong>Plain/);
    expect(html).toMatch(/<ul>.*First.*Second.*<\/ul>/s);
  });
});

const WORD_LIST_HTML =
  '<html xmlns:o="urn:schemas-microsoft-com:office:office"><body><!--StartFragment-->' +
  "<p class=MsoListParagraphCxSpFirst style='text-indent:-.25in;mso-list:l0 level1 lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>·<span style='font:7.0pt \"Times New Roman\"'>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; </span></span></span><![endif]>Apples<o:p></o:p></p>" +
  "<p class=MsoListParagraphCxSpMiddle style='margin-left:1.0in;mso-list:l0 level2 lfo1'><![if !supportLists]><span style='font-family:\"Courier New\"'><span style='mso-list:Ignore'>o<span style='font:7.0pt \"Times New Roman\"'>&nbsp;&nbsp; </span></span></span><![endif]>Granny <b>Smith</b><o:p></o:p></p>" +
  "<p class=MsoListParagraphCxSpLast style='text-indent:-.25in;mso-list:l0 level1 lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>·<span style='font:7.0pt \"Times New Roman\"'>&nbsp;&nbsp;&nbsp; </span></span></span><![endif]>Pears<o:p></o:p></p>" +
  "<p class=MsoNormal>Then steps:</p>" +
  "<p class=MsoListParagraphCxSpFirst style='mso-list:l1 level1 lfo2'><![if !supportLists]><span style='mso-list:Ignore'>1.<span style='font:7.0pt \"Times New Roman\"'>&nbsp;&nbsp; </span></span><![endif]>Wash<o:p></o:p></p>" +
  "<p class=MsoListParagraphCxSpLast style='mso-list:l1 level1 lfo2'><![if !supportLists]><span style='mso-list:Ignore'>2.<span style='font:7.0pt \"Times New Roman\"'>&nbsp;&nbsp; </span></span><![endif]>Eat<o:p></o:p></p>" +
  "<!--EndFragment--></body></html>";

describe("paste from Word", () => {
  it("turns mso-list paragraphs into nested bullet and ordered lists", () => {
    setup();
    paste({
      "text/html": WORD_LIST_HTML,
      "text/plain":
        "·\tApples\no\tGranny Smith\n·\tPears\nThen steps:\n1.\tWash\n2.\tEat",
    });

    const json = editor.getJSON();
    const types = (json.content ?? []).map((n) => n.type);
    expect(types).toEqual(
      expect.arrayContaining(["bulletList", "paragraph", "orderedList"]),
    );
    expect(editor.state.doc.textContent).not.toMatch(/[·]/);
    const html = editor.getHTML();
    // "Granny Smith" nests under "Apples"
    expect(html).toMatch(
      /Apples<\/p><ul><li><p>Granny <strong>Smith<\/strong>/,
    );
    expect(html).toMatch(
      /<ol><li><p>Wash<\/p><\/li><li><p>Eat<\/p><\/li><\/ol>/,
    );
    expect(html).not.toMatch(/<p>o\s/);
  });
});

describe("plain text that is not Markdown", () => {
  it("keeps tags literal and splits paragraphs and hard breaks", () => {
    setup();
    const event = paste({
      "text/plain": "Use <b>bold</b> here\nsecond line\n\nNext para",
    });

    expect(event.defaultPrevented).toBe(true);
    const json = editor.getJSON();
    const blocks = json.content ?? [];
    expect(
      blocks.filter((b) => b.type === "paragraph" && b.content),
    ).toHaveLength(2);
    expect(editor.state.doc.textContent).toContain("Use <b>bold</b> here");
    expect(editor.getHTML()).not.toContain("<strong>");
    expect(blocks[0].content?.some((n) => n.type === "hardBreak")).toBe(true);
  });

  it("inserts a single line inline without splitting the paragraph", () => {
    setup("<p>ab</p>");
    editor.commands.setTextSelection(2);
    paste({ "text/plain": "<i>x</i>" });

    expect(editor.getJSON().content).toHaveLength(1);
    expect(editor.state.doc.textContent).toBe("a<i>x</i>b");
  });
});

describe("tab-separated text outside a table", () => {
  it("becomes a table with a header row", () => {
    setup("<p></p>", "table");
    paste({ "text/plain": "Name\tAge\nAda\t36\nAlan\t41" });

    const html = editor.getHTML();
    expect(html).toContain("<table");
    expect(html).toMatch(/<th[^>]*>.*Name.*<\/th>/s);
    expect(html).toMatch(/<td[^>]*>.*Alan.*<\/td>/s);
  });

  it("stays text when the rows are inconsistent", () => {
    setup("<p></p>", "table");
    paste({ "text/plain": "Name\tAge\nnote without tabs" });

    expect(editor.getHTML()).not.toContain("<table");
  });
});

describe("code copied from VS Code", () => {
  it("becomes a code block with the editor language", () => {
    setup();
    const code = "const a = 1;\nif (a) {\n  log(a);\n}";
    const event = paste({
      "text/plain": code,
      "text/html": `<div style="color: #d4d4d4;font-family: Menlo;white-space: pre;"><div><span style="color: #569cd6;">const</span> a = 1;</div></div>`,
      "vscode-editor-data": JSON.stringify({
        version: 1,
        isFromEmptySelection: false,
        multicursorText: null,
        mode: "typescript",
      }),
    });

    expect(event.defaultPrevented).toBe(true);
    const block = editor.state.doc.firstChild;
    expect(block?.type.name).toBe("codeBlock");
    expect(block?.attrs.language).toBe("typescript");
    expect(block?.textContent).toBe(code);
  });

  it("still parses Markdown copied from VS Code as Markdown", () => {
    setup();
    paste({
      "text/plain": "# Title\n\n- item",
      "vscode-editor-data": JSON.stringify({ version: 1, mode: "markdown" }),
    });

    expect(editor.getHTML()).toMatch(/<h1>Title<\/h1>/);
  });
});

describe("paste of Obsidian review comments (spec 257)", () => {
  it("keeps surrounding plain-text syntax literal when a pasted comment converts", () => {
    setup();
    paste({
      "text/plain":
        "Keep _italic_ ~~strike~~ and %% Dana: Check this %% literal.\n\n    indented <b>html</b>",
    });
    const types: string[] = [];
    let marked = 0;
    editor.state.doc.descendants((node) => {
      types.push(node.type.name);
      if (node.isText && node.marks.length > 0) marked++;
      return true;
    });
    expect(types).toContain("obsidianCommentInline");
    expect(types).not.toContain("codeBlock");
    expect(types).not.toContain("rawHtml");
    expect(marked).toBe(0);
    expect(editor.state.doc.textContent).toBe(
      "Keep _italic_ ~~strike~~ and %% Dana: Check this %% literal.    indented <b>html</b>",
    );
    expect(editor.getHTML()).not.toMatch(/<(em|strong|s|code|pre)\b/);
  });

  it("keeps a whitespace-only line as a hard break inside the same paragraph", () => {
    setup();
    paste({ "text/plain": "a\n   \nb %% Dana: note %%" });
    expect(editor.state.doc.childCount).toBe(1);
    const paragraph = editor.state.doc.firstChild!;
    const types: string[] = [];
    paragraph.descendants((node) => {
      types.push(node.type.name);
      return true;
    });
    expect(types.filter((t) => t === "hardBreak")).toHaveLength(2);
    expect(types).toContain("obsidianCommentInline");
    expect(paragraph.textContent).toBe("a   b %% Dana: note %%");
  });

  it("turns a pasted standalone %% Author: text %% line into a block card", () => {
    setup();
    paste({ "text/plain": "%% Sam: Block note %%" });
    expect(editor.state.doc.firstChild?.type.name).toBe("obsidianCommentBlock");
    expect(editor.state.doc.firstChild?.textContent).toBe(
      "%% Sam: Block note %%",
    );
  });

  it("turns a pasted %% Author: text %% into an inline pill immediately", () => {
    setup();
    const event = paste({
      "text/plain": "Before %% Dana: Check this %% after",
    });
    expect(event.defaultPrevented).toBe(true);
    const text: string[] = [];
    const types: string[] = [];
    editor.state.doc.descendants((node) => {
      types.push(node.type.name);
      if (node.isText) text.push(node.text ?? "");
      return true;
    });
    expect(types).toContain("obsidianCommentInline");
    expect(text.join("")).toBe("Before %% Dana: Check this %% after");
    expect(editor.getHTML()).toContain("obsidian-comment-inline");
  });
});
