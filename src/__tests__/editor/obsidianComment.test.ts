/** @jest-environment jsdom */
import { Editor, Node, type JSONContent } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { productionMarkdownPipeline } from "../helpers/productionSchema";
import { buildPanelsTestEditor } from "../extensions/panels/testEditorHelper";
import { WikilinkNode } from "../../webview/extensions/WikilinkNode";
import { setMarkdownContentWithoutHistory } from "../../webview/core/editorExtensions";
import { makeSyncEditor } from "../helpers/syncSaveEditor";
import { getEditorMarkdownForSync } from "../../webview/utils/markdownSerialization";
import { parseObsidianComments } from "../../shared/reviewComments";
import {
  ObsidianCommentBlock,
  ObsidianCommentInline,
} from "../../webview/extensions/obsidianComment";

const { markdown } = productionMarkdownPipeline();

function save(md: string): string {
  return getEditorMarkdownForSync(makeSyncEditor(md).editor as never);
}

function collect(
  node: JSONContent,
  out: Array<{ type: string; text: string }>,
) {
  if (
    node.type === "obsidianCommentInline" ||
    node.type === "obsidianCommentBlock"
  ) {
    out.push({
      type: node.type,
      text: (node.content ?? []).map((c) => c.text ?? "").join(""),
    });
  }
  (node.content ?? []).forEach((child) => collect(child, out));
}

const fixture = [
  "Intro with %% Dana: tighten this sentence %% inline.",
  "",
  "## Heading with %% Priya: rename %% comment",
  "",
  "- list item %% Sam: add an example %%",
  "",
  "| A                                | B     |",
  "| -------------------------------- | ----- |",
  "| cell %% Alex: check this cell %% | other |",
  "",
  "%%",
  "Dana: block note",
  "second line",
  "%%",
  "",
].join("\n");

describe("Obsidian comment nodes (spec 203)", () => {
  it("round-trips comments in paragraphs, headings, list items, table cells and blocks", () => {
    expect(save(fixture)).toBe(fixture.replace(/\n$/, ""));
  });

  it("parses inline and block comment nodes with raw source content", () => {
    const doc = markdown.parse(fixture);
    const found: Array<{ type: string; text: string }> = [];
    collect(doc, found);
    expect(found.map((f) => f.type)).toEqual([
      "obsidianCommentInline",
      "obsidianCommentInline",
      "obsidianCommentInline",
      "obsidianCommentInline",
      "obsidianCommentBlock",
    ]);
    expect(found[0].text).toBe("%% Dana: tighten this sentence %%");
    expect(found[4].text).toBe("%%\nDana: block note\nsecond line\n%%");
  });

  it("parity: the ProseMirror document and shared parser report the same comments", () => {
    const doc = markdown.parse(fixture);
    const found: Array<{ type: string; text: string }> = [];
    collect(doc, found);
    const parsed = parseObsidianComments(fixture);
    expect(found.map((f) => f.text)).toEqual(parsed.map((c) => c.raw));
  });

  it("editing a neighboring block preserves the comments", () => {
    const editor = makeSyncEditor(fixture);
    const json = editor.editor.getJSON() as JSONContent;
    const first = json.content?.[0];
    const text = first?.content?.find((n) => n.type === "text");
    if (text) text.text = "Intro updated with ";
    const out = getEditorMarkdownForSync(editor.editor as never);
    expect(out).toContain(
      "Intro updated with %% Dana: tighten this sentence %% inline.",
    );
    expect(out).toContain("%% Sam: add an example %%");
    expect(out).toContain("Dana: block note");
  });

  it("a comment-only document still parses to a comment node (not empty text)", () => {
    const only = "%% Dana: only note %%";
    const doc = markdown.parse(only);
    expect(doc.content?.[0]).toMatchObject({ type: "obsidianCommentBlock" });
    expect(save(only)).toBe(only);
  });

  it("leaves %% inside code fences and inline code as literal text", () => {
    const doc = markdown.parse(
      "Use `%% A: x %%` here.\n\n```js\nconst x = '%% A: y %%';\n```\n",
    );
    const found: Array<{ type: string; text: string }> = [];
    collect(doc, found);
    expect(found).toEqual([]);
    expect(save("Use `%% A: x %%` here.")).toBe("Use `%% A: x %%` here.");
  });

  it("round-trips an indented standalone inline comment exact", () => {
    const md = "  %% Dana: indented note %%";
    const doc = markdown.parse(md);
    const found: Array<{ type: string; text: string }> = [];
    collect(doc, found);
    expect(found).toEqual([{ type: "obsidianCommentBlock", text: md }]);
    expect(save(md)).toBe(md);
  });

  it("round-trips CRLF comments without losing line structure", () => {
    const md = "First %% Dana: note %%\r\n\r\n%% Priya: block %%\r\n";
    const out = save(md);
    expect(out).toContain("%% Dana: note %%");
    expect(out).toContain("%% Priya: block %%");
  });

  it("leaves a standalone %% line with no closing line as literal text", () => {
    const plain = "%%\nDana: not closed";
    const doc = markdown.parse(plain);
    const found: Array<{ type: string; text: string }> = [];
    collect(doc, found);
    expect(found).toEqual([]);
  });
});

describe("Obsidian comment node views (spec 250)", () => {
  function mount(raw: string): {
    inline: HTMLElement | null;
    block: HTMLElement | null;
    destroy: () => void;
  } {
    const element = document.body.appendChild(document.createElement("div"));
    const editor = new Editor({
      element,
      extensions: [StarterKit, ObsidianCommentInline, ObsidianCommentBlock],
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Inline " },
              {
                type: "obsidianCommentInline",
                content: [{ type: "text", text: raw }],
              },
            ],
          },
          {
            type: "obsidianCommentBlock",
            content: [{ type: "text", text: raw }],
          },
        ],
      },
    });
    return {
      inline: element.querySelector<HTMLElement>(
        '[data-obsidian-comment="inline"]',
      ),
      block: element.querySelector<HTMLElement>(
        '[data-obsidian-comment="block"]',
      ),
      destroy: () => {
        editor.destroy();
        element.remove();
      },
    };
  }

  it("renders inline author and comment text without literal %%", () => {
    const view = mount("%% Dana Scully: Confirm the date. %%");
    try {
      const inline = view.inline!;
      const author = inline.querySelector<HTMLElement>(
        ".obsidian-comment-author",
      )!;
      const text = inline.querySelector<HTMLElement>(".obsidian-comment-text")!;
      const raw = inline.querySelector<HTMLElement>(".obsidian-comment-raw")!;
      expect(author.textContent).toBe("Dana Scully");
      expect(author.hidden).toBe(false);
      expect(text.textContent).toBe("Confirm the date.");
      expect(author.textContent).not.toBe(text.textContent);
      expect(raw.textContent).toBe("%% Dana Scully: Confirm the date. %%");
      expect(raw.hidden).toBe(true);
      expect(inline.getAttribute("aria-label")).toBe(
        "Dana Scully: Confirm the date.",
      );
      expect(inline.title).toBe("Dana Scully: Confirm the date.");
    } finally {
      view.destroy();
    }
  });

  it("shows a plain authorless comment's text without a fake author", () => {
    const view = mount("%% check this later %%");
    try {
      const inline = view.inline!;
      const author = inline.querySelector<HTMLElement>(
        ".obsidian-comment-author",
      )!;
      const text = inline.querySelector<HTMLElement>(".obsidian-comment-text")!;
      expect(author.hidden).toBe(true);
      expect(author.textContent).toBe("");
      expect(text.textContent).toBe("check this later");
      expect(inline.getAttribute("aria-label")).toBe("check this later");
      const block = view.block!;
      expect(
        block.querySelector<HTMLElement>(".obsidian-comment-avatar")!.hidden,
      ).toBe(true);
      expect(
        block.querySelector<HTMLElement>(".obsidian-comment-text")!.textContent,
      ).toBe("check this later");
    } finally {
      view.destroy();
    }
  });
});

describe("typed Obsidian comments (spec 257)", () => {
  function mount(extra: any[] = []): {
    editor: Editor;
    element: HTMLElement;
  } {
    const element = document.body.appendChild(document.createElement("div"));
    const editor = buildPanelsTestEditor(
      [
        "obsidianCommentInline",
        "obsidianCommentBlock",
        "markdownInputRules",
        "codeBlock",
        "code",
        "bulletList",
        "listItem",
        "undoGrouping",
      ],
      { element },
    );
    setMarkdownContentWithoutHistory(editor, "");
    if (extra.length > 0) {
      editor.destroy();
      element.remove();
      const el2 = document.body.appendChild(document.createElement("div"));
      const ed2 = new Editor({
        element: el2,
        extensions: [
          StarterKit,
          ObsidianCommentInline,
          ObsidianCommentBlock,
          ...extra,
        ],
      });
      return { editor: ed2, element: el2 };
    }
    return { editor, element };
  }

  function typeText(target: Editor, text: string): void {
    for (const ch of text) {
      const { from, to } = target.state.selection;
      const handled = target.view.someProp("handleTextInput", (f) =>
        f(target.view, from, to, ch, () =>
          target.state.tr.insertText(ch, from, to),
        ),
      );
      if (!handled) {
        target.view.dispatch(target.state.tr.insertText(ch, from, to));
      }
    }
  }

  function commentNodes(target: Editor): Array<{ type: string; raw: string }> {
    const out: Array<{ type: string; raw: string }> = [];
    target.state.doc.descendants((node) => {
      if (node.type.name.startsWith("obsidianComment")) {
        out.push({ type: node.type.name, raw: node.textContent });
        return false;
      }
      return true;
    });
    return out;
  }

  it("converts typed %% Author: text %% within a paragraph to an inline pill immediately", () => {
    const { editor, element } = mount();
    try {
      editor.commands.focus();
      typeText(editor, "Intro %% Dana: Check this %% tail");
      expect(commentNodes(editor)).toEqual([
        { type: "obsidianCommentInline", raw: "%% Dana: Check this %%" },
      ]);
      expect(
        element.querySelectorAll('[data-obsidian-comment="inline"]'),
      ).toHaveLength(1);
      expect(
        element.querySelector(".obsidian-comment-author")?.textContent,
      ).toBe("Dana");
      expect(element.querySelector(".obsidian-comment-text")?.textContent).toBe(
        "Check this",
      );
      expect(getEditorMarkdownForSync(editor).trim()).toBe(
        "Intro %% Dana: Check this %% tail",
      );
    } finally {
      editor.destroy();
      element.remove();
    }
  });

  it("shows a typed plain comment body without a fake author", () => {
    const { editor, element } = mount();
    try {
      editor.commands.focus();
      typeText(editor, "Note %% check this later %% done");
      expect(commentNodes(editor)).toEqual([
        { type: "obsidianCommentInline", raw: "%% check this later %%" },
      ]);
      const pill = element.querySelector<HTMLElement>(
        '[data-obsidian-comment="inline"]',
      )!;
      expect(
        pill.querySelector<HTMLElement>(".obsidian-comment-author")!.hidden,
      ).toBe(true);
      expect(
        pill.querySelector<HTMLElement>(".obsidian-comment-text")!.textContent,
      ).toBe("check this later");
      expect(getEditorMarkdownForSync(editor).trim()).toBe(
        "Note %% check this later %% done",
      );
    } finally {
      editor.destroy();
      element.remove();
    }
  });

  it("one undo restores the typed text", () => {
    const { editor, element } = mount();
    try {
      editor.commands.focus();
      typeText(editor, "Before %% Dana: Undo me %%");
      expect(commentNodes(editor)).toHaveLength(1);
      editor.commands.undo();
      expect(commentNodes(editor)).toEqual([]);
      expect(editor.state.doc.textContent).toBe("Before %% Dana: Undo me %%");
    } finally {
      editor.destroy();
      element.remove();
    }
  });

  it("converts comments typed directly before or after an existing pill with a separating space", () => {
    const { editor, element } = mount();
    try {
      editor.commands.focus();
      typeText(editor, "%% Dana: First %%");
      typeText(editor, "%% Sam: Second %%");
      expect(commentNodes(editor)).toEqual([
        { type: "obsidianCommentInline", raw: "%% Dana: First %%" },
        { type: "obsidianCommentInline", raw: "%% Sam: Second %%" },
      ]);
      const saved = getEditorMarkdownForSync(editor).trim();
      expect(saved).toBe("%% Dana: First %% %% Sam: Second %%");
      const found: Array<{ type: string; text: string }> = [];
      collect(markdown.parse(saved), found);
      expect(found).toEqual([
        { type: "obsidianCommentInline", text: "%% Dana: First %%" },
        { type: "obsidianCommentInline", text: "%% Sam: Second %%" },
      ]);
      expect(element.querySelectorAll(".obsidian-comment-inline")).toHaveLength(
        2,
      );
    } finally {
      editor.destroy();
      element.remove();
    }
  });

  it("inserts a separating space when typing a pill before an existing pill", () => {
    const { editor, element } = mount();
    try {
      editor.commands.setContent({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "obsidianCommentInline",
                content: [{ type: "text", text: "%% Sam: Existing %%" }],
              },
            ],
          },
        ],
      });
      editor.commands.setTextSelection(1);
      typeText(editor, "%% Dana: New %%");
      expect(commentNodes(editor)).toEqual([
        { type: "obsidianCommentInline", raw: "%% Dana: New %%" },
        { type: "obsidianCommentInline", raw: "%% Sam: Existing %%" },
      ]);
      const saved = getEditorMarkdownForSync(editor).trim();
      expect(saved).toBe("%% Dana: New %% %% Sam: Existing %%");
      const found: Array<{ type: string; text: string }> = [];
      collect(markdown.parse(saved), found);
      expect(found).toEqual([
        { type: "obsidianCommentInline", text: "%% Dana: New %%" },
        { type: "obsidianCommentInline", text: "%% Sam: Existing %%" },
      ]);
      expect(element.querySelectorAll(".obsidian-comment-inline")).toHaveLength(
        2,
      );
    } finally {
      editor.destroy();
      element.remove();
    }
  });

  it("keeps a comment containing an inline atom literal until save and reopens it as a pill", () => {
    const element = document.body.appendChild(document.createElement("div"));
    const editor = new Editor({
      element,
      extensions: [
        StarterKit,
        ObsidianCommentInline,
        ObsidianCommentBlock,
        WikilinkNode,
      ],
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "%% Dana: see " },
              {
                type: "wikilink",
                attrs: {
                  identifier: "Roadmap",
                  alias: "",
                  broken: false,
                  embedded: false,
                },
              },
              { type: "text", text: " %" },
            ],
          },
        ],
      },
    });
    try {
      editor.commands.focus("end");
      const { from, to } = editor.state.selection;
      const handled = editor.view.someProp("handleTextInput", (f) =>
        f(editor.view, from, to, "%", () =>
          editor.state.tr.insertText("%", from, to),
        ),
      );
      if (!handled) {
        editor.view.dispatch(editor.state.tr.insertText("%", from, to));
      }
      expect(commentNodes(editor)).toEqual([]);
      const saved = markdown.serialize(editor.getJSON()).trim();
      expect(saved).toBe("%% Dana: see [[Roadmap]] %%");
      const reloaded = markdown.parse(saved);
      const found: Array<{ type: string; text: string }> = [];
      collect(reloaded, found);
      expect(found).toEqual([
        { type: "obsidianCommentBlock", text: "%% Dana: see [[Roadmap]] %%" },
      ]);
    } finally {
      editor.destroy();
      element.remove();
    }
  });

  it("keeps %%% and unclosed %% literal", () => {
    const { editor, element } = mount();
    try {
      editor.commands.focus();
      typeText(editor, "A %%% B");
      expect(commentNodes(editor)).toEqual([]);
      expect(editor.state.doc.textContent).toBe("A %%% B");
      editor.commands.setContent({
        type: "doc",
        content: [{ type: "paragraph" }],
      });
      editor.commands.focus();
      typeText(editor, "%%% note %%");
      expect(commentNodes(editor)).toEqual([]);
      expect(editor.state.doc.textContent).toBe("%%% note %%");
      editor.commands.setContent({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "%% note " }],
          },
        ],
      });
      editor.commands.focus("end");
      const closing = editor.state.selection;
      const closingHandled = editor.view.someProp("handleTextInput", (f) =>
        f(editor.view, closing.from, closing.to, "%%%", () =>
          editor.state.tr.insertText("%%%", closing.from, closing.to),
        ),
      );
      if (!closingHandled) {
        editor.view.dispatch(
          editor.state.tr.insertText("%%%", closing.from, closing.to),
        );
      }
      expect(commentNodes(editor)).toEqual([]);
      expect(editor.state.doc.textContent).toBe("%% note %%%");
      editor.commands.setContent({
        type: "doc",
        content: [{ type: "paragraph" }],
      });
      editor.commands.focus();
      typeText(editor, "Unclosed %% Dana: text");
      expect(commentNodes(editor)).toEqual([]);
      expect(editor.state.doc.textContent).toBe("Unclosed %% Dana: text");
    } finally {
      editor.destroy();
      element.remove();
    }
  });

  it("leaves comments literal inside a code block", () => {
    const { editor, element } = mount();
    try {
      editor.commands.setContent({
        type: "doc",
        content: [{ type: "codeBlock" }],
      });
      editor.commands.focus();
      typeText(editor, "%% Dana: code %%");
      expect(commentNodes(editor)).toEqual([]);
      expect(editor.state.doc.firstChild?.type.name).toBe("codeBlock");
      expect(editor.state.doc.textContent).toBe("%% Dana: code %%");
    } finally {
      editor.destroy();
      element.remove();
    }
  });

  it("leaves comments literal inside inline code", () => {
    const { editor, element } = mount();
    try {
      editor.commands.setContent({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "before " },
              { type: "text", text: "code", marks: [{ type: "code" }] },
            ],
          },
        ],
      });
      editor.commands.setTextSelection(11);
      typeText(editor, " %% Dana: code %%");
      expect(commentNodes(editor)).toEqual([]);
      expect(editor.state.doc.textContent).toContain("%% Dana: code %%");
    } finally {
      editor.destroy();
      element.remove();
    }
  });

  it("leaves comments literal inside a frontmatter node", () => {
    const Frontmatter = Node.create({
      name: "frontmatter",
      group: "block",
      content: "text*",
      renderHTML() {
        return ["div", { "data-frontmatter": "" }, 0];
      },
      parseHTML() {
        return [{ tag: "div[data-frontmatter]" }];
      },
    });
    const element = document.body.appendChild(document.createElement("div"));
    const editor = new Editor({
      element,
      extensions: [
        StarterKit,
        ObsidianCommentInline,
        ObsidianCommentBlock,
        Frontmatter,
      ],
      content: {
        type: "doc",
        content: [
          { type: "frontmatter", content: [{ type: "text", text: "t: " }] },
        ],
      },
    });
    try {
      editor.commands.setTextSelection(4);
      typeText(editor, "%% Dana: fm %%");
      expect(commentNodes(editor)).toEqual([]);
      expect(editor.state.doc.textContent).toBe("t: %% Dana: fm %%");
    } finally {
      editor.destroy();
      element.remove();
    }
  });

  it("round-trips the exact typed raw text through save and parse", () => {
    const { editor, element } = mount();
    try {
      editor.commands.focus();
      const typed = "Keep  %% Dana:  Spacing  %%  here";
      typeText(editor, typed);
      const raw = commentNodes(editor)[0]?.raw;
      expect(raw).toBe("%% Dana:  Spacing  %%");
      const saved = getEditorMarkdownForSync(editor).trim();
      expect(saved).toBe(typed);
      const reparsed = markdown.parse(saved);
      expect(markdown.serialize(reparsed).trim()).toBe(typed);
    } finally {
      editor.destroy();
      element.remove();
    }
  });

  it("turns a pasted Markdown comment into a pill and saves it byte-identical", () => {
    const { editor, element } = mount();
    try {
      editor.commands.insertContent("Before %% Dana: Pasted %% after", {
        contentType: "markdown",
      } as never);
      expect(commentNodes(editor)).toEqual([
        { type: "obsidianCommentInline", raw: "%% Dana: Pasted %%" },
      ]);
      expect(
        element.querySelectorAll('[data-obsidian-comment="inline"]'),
      ).toHaveLength(1);
      expect(getEditorMarkdownForSync(editor).trim()).toBe(
        "Before %% Dana: Pasted %% after",
      );
    } finally {
      editor.destroy();
      element.remove();
    }
  });

  it("converts a typed comment inside a table cell and escapes a pipe without breaking the table", () => {
    const { editor, element } = mount();
    try {
      setMarkdownContentWithoutHistory(editor, "");
      editor.commands.setContent(
        markdown.parse("| A | B |\n| --- | --- |\n| Cell | other |") as never,
      );
      let targetPos = -1;
      editor.state.doc.descendants((node, pos) => {
        if (targetPos < 0 && node.isText && node.text === "Cell") {
          targetPos = pos + node.text.length;
        }
        return true;
      });
      expect(targetPos).toBeGreaterThan(0);
      editor.commands.setTextSelection(targetPos);
      typeText(editor, " %% Alex: check | pipe %%");
      expect(commentNodes(editor)).toEqual([
        { type: "obsidianCommentInline", raw: "%% Alex: check | pipe %%" },
      ]);
      const saved = getEditorMarkdownForSync(editor);
      expect(saved).toContain("Cell %% Alex: check \\| pipe %%");
      expect(saved.match(/^\|/gm)?.length).toBeGreaterThanOrEqual(3);
      const found: Array<{ type: string; text: string }> = [];
      collect(markdown.parse(saved), found);
      expect(found).toEqual([
        { type: "obsidianCommentInline", text: "%% Alex: check | pipe %%" },
      ]);
    } finally {
      editor.destroy();
      element.remove();
    }
  });
});
