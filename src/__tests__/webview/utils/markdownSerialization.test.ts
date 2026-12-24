/** @jest-environment node */

/**
 * Unit tests for the shared sentinel/newline sanitizer used by both
 * full-document save (getEditorMarkdownForSync) and selection copy
 * (copyMarkdown.ts's getSelectionAsMarkdown).
 */

import type { JSONContent } from "@tiptap/core";
import {
  getEditorMarkdownForSync,
  isMarkdownSerializationError,
  sanitizeSerializedMarkdown,
} from "../../../webview/utils/markdownSerialization";

/** A mock editor whose blocks serialize to the given Markdown strings. */
function editorOf(blocks: Array<string | (() => unknown)>) {
  const content: JSONContent[] = blocks.map((_, i) => ({
    type: i === 1 && typeof blocks[1] === "function" ? "heading" : "paragraph",
    attrs: { index: i },
    content: [{ type: "text", text: "x" }],
  }));
  return {
    getJSON: () => ({ type: "doc", content }),
    markdown: {
      serialize: (doc: JSONContent) => {
        const block = blocks[doc.content?.[0]?.attrs?.index as number];
        return typeof block === "function" ? block() : block;
      },
    },
  } as never;
}

describe("sanitizeSerializedMarkdown", () => {
  it("keeps literal section signs and collapses 5+ newlines by default", () => {
    const input = "a§§b\n\n\n\n\nc";
    const output = sanitizeSerializedMarkdown(input);
    expect(output).toContain("a§§b");
    expect(output).toContain("\n\n\n\nc");
  });

  it("preserves 1-3 blank lines when trimBlankLines is not requested", () => {
    const input = "a\n\n\nb";
    expect(sanitizeSerializedMarkdown(input)).toBe(input);
  });

  it("collapses all blank lines to a single one when trimBlankLines is true", () => {
    const input = "a\n\n\n\nb";
    expect(sanitizeSerializedMarkdown(input, { trimBlankLines: true })).toBe(
      "a\n\nb",
    );
  });
});

describe("getEditorMarkdownForSync — save contract (spec 135)", () => {
  let errorSpy: jest.SpyInstance;
  beforeEach(() => {
    errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => errorSpy.mockRestore());

  it("throws a MarkdownSerializationError naming the block when it throws", () => {
    const editor = editorOf([
      "a",
      () => {
        throw new Error("boom");
      },
      "c",
    ]);
    let caught: unknown;
    try {
      getEditorMarkdownForSync(editor);
    } catch (error) {
      caught = error;
    }
    expect(isMarkdownSerializationError(caught)).toBe(true);
    expect((caught as { blockType: string }).blockType).toBe("heading");
  });

  it("throws when a block serializer returns a non-string", () => {
    expect(() => getEditorMarkdownForSync(editorOf(["a", () => 42]))).toThrow(
      /heading/,
    );
  });

  it("keeps two trailing spaces before a non-blank line (a hard break)", () => {
    expect(getEditorMarkdownForSync(editorOf(["one  \ntwo"]))).toBe(
      "one  \ntwo",
    );
  });

  it("trims other trailing whitespace", () => {
    expect(
      getEditorMarkdownForSync(editorOf(["one \ntwo\t", "three   "])),
    ).toBe("one\ntwo\n\nthree");
  });

  it("compresses table lines only, keeping escaped pipes inside a cell", () => {
    const table = "| a \\| b | c |\n| --- | --- |\n| 1   | 2   |";
    expect(
      getEditorMarkdownForSync(editorOf(["x | y | z", table]), {
        compressTables: true,
      }),
    ).toBe("x | y | z\n\n|a \\| b|c|\n|---|---|\n|1|2|");
  });

  it("does not compress a table inside a blockquote", () => {
    const quoted = "> | a | b |\n> | --- | --- |";
    expect(
      getEditorMarkdownForSync(editorOf([quoted]), { compressTables: true }),
    ).toBe(quoted);
  });
});
