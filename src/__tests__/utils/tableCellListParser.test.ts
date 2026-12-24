import { buildTableCellBlocks } from "../../webview/utils/tableCellListParser";
import type { JSONContent } from "@tiptap/core";

const text = (t: string): JSONContent => ({ type: "text", text: t });
const hb: JSONContent = { type: "hardBreak" };

describe("buildTableCellBlocks", () => {
  it("wraps plain content (no markers) in a single paragraph unchanged", () => {
    const result = buildTableCellBlocks([text("Hello world")]);
    expect(result).toEqual([
      { type: "paragraph", content: [text("Hello world")] },
    ]);
  });

  it("merges consecutive plain lines into one paragraph joined by hardBreak", () => {
    const result = buildTableCellBlocks([text("Row 1"), hb, text("Row 2")]);
    expect(result).toEqual([
      { type: "paragraph", content: [text("Row 1"), hb, text("Row 2")] },
    ]);
  });

  it("builds a single-level bullet list", () => {
    const result = buildTableCellBlocks([text("- Alpha"), hb, text("- Beta")]);
    expect(result).toEqual([
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [{ type: "paragraph", content: [text("Alpha")] }],
          },
          {
            type: "listItem",
            content: [{ type: "paragraph", content: [text("Beta")] }],
          },
        ],
      },
    ]);
  });

  it("builds a 3-level nested bullet list from cycling markers and 2-space indent", () => {
    const result = buildTableCellBlocks([
      text("- L1"),
      hb,
      text("  + L2"),
      hb,
      text("    * L3"),
    ]);
    expect(result).toEqual([
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              { type: "paragraph", content: [text("L1")] },
              {
                type: "bulletList",
                content: [
                  {
                    type: "listItem",
                    content: [
                      { type: "paragraph", content: [text("L2")] },
                      {
                        type: "bulletList",
                        content: [
                          {
                            type: "listItem",
                            content: [
                              { type: "paragraph", content: [text("L3")] },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ]);
  });

  it("depth comes from indentation only — non-cycling markers still nest correctly", () => {
    const result = buildTableCellBlocks([
      text("- L1"),
      hb,
      text("  - L2"), // same '-' marker as L1, but indented — still depth 1
    ]);
    expect(result).toEqual([
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              { type: "paragraph", content: [text("L1")] },
              {
                type: "bulletList",
                content: [
                  {
                    type: "listItem",
                    content: [{ type: "paragraph", content: [text("L2")] }],
                  },
                ],
              },
            ],
          },
        ],
      },
    ]);
  });

  it("builds an ordered list, omitting start attr when it starts at 1", () => {
    const result = buildTableCellBlocks([
      text("1. First"),
      hb,
      text("2. Second"),
    ]);
    expect(result).toEqual([
      {
        type: "orderedList",
        content: [
          {
            type: "listItem",
            content: [{ type: "paragraph", content: [text("First")] }],
          },
          {
            type: "listItem",
            content: [{ type: "paragraph", content: [text("Second")] }],
          },
        ],
      },
    ]);
  });

  it("sets attrs.start when an ordered list does not start at 1", () => {
    const result = buildTableCellBlocks([text("3. Third")]);
    expect(result).toEqual([
      {
        type: "orderedList",
        attrs: { start: 3 },
        content: [
          {
            type: "listItem",
            content: [{ type: "paragraph", content: [text("Third")] }],
          },
        ],
      },
    ]);
  });

  it("treats a same-depth kind change as a new sibling top-level block, not nesting", () => {
    const result = buildTableCellBlocks([text("- L1"), hb, text("1. Ordered")]);
    expect(result).toEqual([
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [{ type: "paragraph", content: [text("L1")] }],
          },
        ],
      },
      {
        type: "orderedList",
        content: [
          {
            type: "listItem",
            content: [{ type: "paragraph", content: [text("Ordered")] }],
          },
        ],
      },
    ]);
  });

  it("mixes bullet and ordered lists at different nesting depths", () => {
    const result = buildTableCellBlocks([
      text("- L1"),
      hb,
      text("  1. Nested"),
    ]);
    expect(result).toEqual([
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              { type: "paragraph", content: [text("L1")] },
              {
                type: "orderedList",
                content: [
                  {
                    type: "listItem",
                    content: [{ type: "paragraph", content: [text("Nested")] }],
                  },
                ],
              },
            ],
          },
        ],
      },
    ]);
  });

  it("mixes plain paragraphs and a list in one cell as sibling blocks", () => {
    const result = buildTableCellBlocks([
      text("Intro"),
      hb,
      text("- BulletLine"),
      hb,
      text("Trailing"),
    ]);
    expect(result).toEqual([
      { type: "paragraph", content: [text("Intro")] },
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [{ type: "paragraph", content: [text("BulletLine")] }],
          },
        ],
      },
      { type: "paragraph", content: [text("Trailing")] },
    ]);
  });

  it("preserves inline marks after the stripped marker", () => {
    const bold: JSONContent = {
      type: "text",
      text: "Bold",
      marks: [{ type: "bold" }],
    };
    const result = buildTableCellBlocks([text("- "), bold, text(" text")]);
    expect(result).toEqual([
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [{ type: "paragraph", content: [bold, text(" text")] }],
          },
        ],
      },
    ]);
  });

  it("returns an empty paragraph for an empty cell", () => {
    const result = buildTableCellBlocks([]);
    expect(result).toEqual([{ type: "paragraph", content: [] }]);
  });

  it("builds a heading node from an ATX marker line", () => {
    const result = buildTableCellBlocks([text("## Product Info")]);
    expect(result).toEqual([
      {
        type: "heading",
        attrs: { level: 2 },
        content: [text("Product Info")],
      },
    ]);
  });

  it("recognizes all six ATX heading levels", () => {
    for (let level = 1; level <= 6; level += 1) {
      const marker = "#".repeat(level);
      const result = buildTableCellBlocks([text(`${marker} Title`)]);
      expect(result).toEqual([
        { type: "heading", attrs: { level }, content: [text("Title")] },
      ]);
    }
  });

  it("keeps a heading as its own block, separate from surrounding paragraphs", () => {
    const result = buildTableCellBlocks([
      text("Intro"),
      hb,
      text("### Section"),
      hb,
      text("Trailing"),
    ]);
    expect(result).toEqual([
      { type: "paragraph", content: [text("Intro")] },
      { type: "heading", attrs: { level: 3 }, content: [text("Section")] },
      { type: "paragraph", content: [text("Trailing")] },
    ]);
  });

  it("preserves inline marks after the stripped heading marker", () => {
    const bold: JSONContent = {
      type: "text",
      text: "Bold",
      marks: [{ type: "bold" }],
    };
    const result = buildTableCellBlocks([text("# "), bold, text(" text")]);
    expect(result).toEqual([
      {
        type: "heading",
        attrs: { level: 1 },
        content: [bold, text(" text")],
      },
    ]);
  });

  it("does not treat a heading line as breaking out of a preceding list", () => {
    const result = buildTableCellBlocks([
      text("- L1"),
      hb,
      text("# Not a list item"),
    ]);
    expect(result).toEqual([
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [{ type: "paragraph", content: [text("L1")] }],
          },
        ],
      },
      {
        type: "heading",
        attrs: { level: 1 },
        content: [text("Not a list item")],
      },
    ]);
  });
});
