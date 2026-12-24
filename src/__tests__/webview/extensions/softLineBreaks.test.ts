/**
 * @jest-environment jsdom
 */

import { Marked } from "marked";
import { MarkdownManager } from "@tiptap/markdown";
import { Document } from "@tiptap/extension-document";
import { HardBreak } from "@tiptap/extension-hard-break";
import { Text } from "@tiptap/extension-text";
import Paragraph from "@tiptap/extension-paragraph";
import {
  registerMarkedInstance,
  getMarkedBreaksOption,
  setCollapseSoftLineBreaks,
} from "../../../webview/extensions/softLineBreaks";

/** Mirrors how editorExtensions.ts wires its Marked instance. */
function createManager(): MarkdownManager {
  const marked = new Marked();
  registerMarkedInstance(marked);
  return new MarkdownManager({
    marked: marked as unknown as typeof import("marked").marked,
    markedOptions: { gfm: true, breaks: getMarkedBreaksOption() },
    extensions: [Document, Paragraph, HardBreak, Text],
  });
}

describe("softLineBreaks — collapseSoftLineBreaks setting", () => {
  afterEach(() => setCollapseSoftLineBreaks(false));

  it("renders a single newline as a hardBreak node when disabled (default)", () => {
    setCollapseSoftLineBreaks(false);
    const manager = createManager();
    const doc = manager.parse("Line one\nLine two.");

    expect(doc).toEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Line one" },
            { type: "hardBreak" },
            { type: "text", text: "Line two." },
          ],
        },
      ],
    });
  });

  it("keeps a single newline inside the text node when enabled", () => {
    setCollapseSoftLineBreaks(true);
    const manager = createManager();
    const doc = manager.parse("Line one\nLine two.");

    expect(doc).toEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Line one\nLine two." }],
        },
      ],
    });
  });

  it("round-trips the original newline through serialize when enabled", () => {
    setCollapseSoftLineBreaks(true);
    const manager = createManager();
    const md = "Line one\nLine two.\nLine three.";
    const doc = manager.parse(md);
    const out = manager.serialize(doc);

    expect(out.trim()).toBe(md);
  });

  it("a newly created marked instance picks up the current setting", () => {
    setCollapseSoftLineBreaks(true);
    const manager = createManager();
    const doc = manager.parse("A\nB");

    expect(doc.content?.[0]?.content).toEqual([{ type: "text", text: "A\nB" }]);
  });
});
