/** @jest-environment jsdom */
import { Editor, type JSONContent } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { productionMarkdownPipeline } from "../helpers/productionSchema";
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
