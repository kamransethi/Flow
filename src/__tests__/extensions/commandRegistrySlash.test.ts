/** @jest-environment jsdom */

import { Editor, getSchema, type JSONContent } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import { EditorState } from "@tiptap/pm/state";
import type { CommandProviderItem } from "../../webview/extensions/CommandRegistry";

let capturedConfig: {
  items: (arg: { query: string }) => CommandProviderItem[];
  allow: (arg: {
    state: EditorState;
    range: { from: number; to: number };
  }) => boolean;
} | null = null;

jest.mock("@tiptap/suggestion", () => ({
  Suggestion: jest.fn((config) => {
    capturedConfig = config;
    return {};
  }),
}));

const runBlockMenuCommand = jest.fn();
jest.mock("../../webview/core/blockMenu", () => ({
  runBlockMenuCommand: (...args: unknown[]) => runBlockMenuCommand(...args),
}));

async function slashItems(query: string): Promise<CommandProviderItem[]> {
  capturedConfig = null;
  jest.resetModules();
  const { CommandRegistry } =
    await import("../../webview/extensions/CommandRegistry");
  CommandRegistry.config.addProseMirrorPlugins!.call({ editor: {} } as never);
  return capturedConfig!.items({ query });
}

describe("slash menu items", () => {
  beforeEach(() => runBlockMenuCommand.mockClear());

  it("groups the catalogue under headings when there is no query", async () => {
    const items = await slashItems("");

    const headers = items.filter((i) => i.isGroupHeader).map((i) => i.title);
    expect(headers.length).toBeGreaterThan(1);
    expect(items[0].isGroupHeader).toBe(true);
    expect(new Set(headers).size).toBe(headers.length);
  });

  it("returns a flat ranked list for a query", async () => {
    const items = await slashItems("tbl");

    expect(items.some((i) => i.isGroupHeader)).toBe(false);
    expect(items[0].title).toBe("Insert table");
  });

  it("matches mermaid and h2 like the block menu", async () => {
    expect((await slashItems("mermaid"))[0].title).toBe(
      "Insert Mermaid diagram",
    );
    expect((await slashItems("h2"))[0].title).toBe("Heading 2");
  });

  it("runs the registry command with the slash range", async () => {
    const [table] = await slashItems("tbl");
    const editor = { id: "editor" };
    const range = { from: 3, to: 7 };

    table.command({ editor, range });

    expect(runBlockMenuCommand).toHaveBeenCalledWith(
      editor,
      "table.insertDefault",
      { range },
    );
  });

  it("shows the registry description and an icon name on every item", async () => {
    const items = (await slashItems("")).filter((i) => !i.isGroupHeader);

    expect(items.length).toBeGreaterThan(20);
    for (const item of items) {
      expect(item.description).toBeTruthy();
      expect(item.icon).toMatch(/^[a-z][a-z0-9-]*$/);
    }
  });
});

describe("slash menu allow", () => {
  const schema = getSchema([StarterKit]);

  async function allowIn(block: JSONContent): Promise<boolean> {
    await slashItems("");
    const doc = schema.nodeFromJSON({ type: "doc", content: [block] });
    const state = EditorState.create({ schema, doc });
    // Position 1 is the start of the first block's inline content.
    return capturedConfig!.allow({ state, range: { from: 1, to: 2 } });
  }

  it("opens in a paragraph", async () => {
    expect(
      await allowIn({
        type: "paragraph",
        content: [{ type: "text", text: "/" }],
      }),
    ).toBe(true);
  });

  it("does not open inside a code block", async () => {
    expect(
      await allowIn({
        type: "codeBlock",
        attrs: { language: "bash" },
        content: [{ type: "text", text: "/" }],
      }),
    ).toBe(false);
  });

  it("does not open inside inline code", async () => {
    expect(
      await allowIn({
        type: "paragraph",
        content: [{ type: "text", text: "/", marks: [{ type: "code" }] }],
      }),
    ).toBe(false);
  });
});

describe("slash menu file and image suggestion items", () => {
  it("replace the slash range once and insert the file link or image at the range start", async () => {
    jest.resetModules();
    const { fileCache } = await import("../../webview/utils/fileCache");
    fileCache.setFiles([
      { filename: "Notes.md", path: "docs/Notes.md" },
      { filename: "cover.png", path: "media/cover.png" },
    ]);
    capturedConfig = null;
    const { CommandRegistry } =
      await import("../../webview/extensions/CommandRegistry");
    CommandRegistry.config.addProseMirrorPlugins!.call({
      editor: {},
    } as never);
    const editor = new Editor({
      element: document.body.appendChild(document.createElement("div")),
      extensions: [StarterKit, Image],
      content: "<p>/link notes</p>",
    });
    try {
      const fileItem = capturedConfig!.items({ query: "link notes" })[0];
      expect(fileItem).toBeDefined();
      fileItem.command({ editor, range: { from: 1, to: 12 } });
      expect(editor.state.doc.textContent).not.toContain("/link");
      let href = "";
      editor.state.doc.descendants((node) => {
        if (node.isText) {
          const mark = node.marks.find((m) => m.type.name === "link");
          if (mark) href = String(mark.attrs.href);
        }
        return true;
      });
      expect(href).toBe("docs/Notes.md");

      editor.commands.setContent("<p>/image cover</p>");
      const imageItem = capturedConfig!.items({ query: "image cover" })[0];
      expect(imageItem).toBeDefined();
      imageItem.command({ editor, range: { from: 1, to: 13 } });
      expect(editor.state.doc.textContent).not.toContain("/image");
      let src = "";
      editor.state.doc.descendants((node) => {
        if (node.type.name === "image") src = String(node.attrs.src);
        return true;
      });
      expect(src).toBe("media/cover.png");
    } finally {
      editor.destroy();
      document.body.innerHTML = "";
    }
  });
});
