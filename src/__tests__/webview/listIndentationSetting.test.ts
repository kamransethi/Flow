/** @jest-environment jsdom */

import { getEditorMarkdownForSync } from "../../webview/utils/markdownSerialization";
import { makeSyncEditor } from "../helpers/syncSaveEditor";
import { productionMarkdownPipeline } from "../helpers/productionSchema";
import {
  applyListIndentSpaces,
  getListIndentSize,
} from "../../webview/utils/listIndentation";
import type { Editor } from "@tiptap/core";

function save(md: string): string {
  return getEditorMarkdownForSync(makeSyncEditor(md).editor as never);
}

afterEach(() => {
  applyListIndentSpaces("2");
});

describe("listIndentSpaces setting", () => {
  it("defaults to 2 spaces for nested bullets", () => {
    expect(getListIndentSize()).toBe(2);
    expect(save("- a\n  - b")).toBe("- a\n  - b");
  });

  it("writes 4-space nested bullets when set to 4", () => {
    applyListIndentSpaces("4");
    expect(getListIndentSize()).toBe(4);
    expect(save("- a\n  - b")).toBe("- a\n    - b");
    expect(save("- a\n    - b")).toBe("- a\n    - b");
  });

  it("writes 4-space nested ordered lists when set to 4", () => {
    applyListIndentSpaces("4");
    expect(save("1. a\n  1. b")).toBe("1. a\n    1. b");
  });

  it("updates an already-built Markdown manager live", () => {
    const { markdown } = productionMarkdownPipeline();
    const doc = markdown.parse("- a\n  - b");
    applyListIndentSpaces("4", { markdown } as unknown as Editor);
    expect(markdown.serialize(doc)).toBe("- a\n    - b");
  });

  it("ignores unknown values", () => {
    applyListIndentSpaces("3");
    expect(getListIndentSize()).toBe(2);
  });
});
