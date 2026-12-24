/** @jest-environment jsdom */

/**
 * Paste fidelity: rich HTML on the clipboard is converted to markdown by
 * turndown (htmlToMarkdown) and inserted through the PRODUCTION markdown
 * parser. Every mark the clipboard carries must survive that hop.
 */

import { Node as PMNode } from "@tiptap/pm/model";
import { htmlToMarkdown } from "../../webview/utils/pasteHandler";
import { productionMarkdownPipeline } from "../helpers/productionSchema";

const { schema, markdown } = productionMarkdownPipeline();

function pastedMarks(html: string): { marks: Set<string>; text: string } {
  const md = htmlToMarkdown(html);
  const doc = PMNode.fromJSON(schema, markdown.parse(md));
  const marks = new Set<string>();
  doc.descendants((n) => {
    n.marks.forEach((m) => marks.add(m.type.name));
  });
  return { marks, text: doc.textContent };
}

describe("paste keeps clipboard formatting", () => {
  it("keeps highlight (<mark>) as a highlight, not literal ==text==", () => {
    // Regression: turndown wrote `==lit==`, which the editor's markdown
    // parser does not recognise, so the paste showed the equals signs.
    const { marks, text } = pastedMarks("<p>a <mark>lit</mark> b</p>");
    expect(marks).toContain("highlight");
    expect(text).not.toContain("==");
  });

  it.each([
    ["<u>", "<p>a <u>under</u> b</p>", "underline"],
    ["<s>", "<p>a <s>struck</s> b</p>", "strike"],
    ["<strong>", "<p>a <strong>bold</strong> b</p>", "bold"],
    ["<em>", "<p>a <em>it</em> b</p>", "italic"],
  ])("keeps %s", (_label, html, mark) => {
    expect(pastedMarks(html).marks).toContain(mark);
  });

  it("keeps <sup>/<sub> and their text through to the saved markdown", () => {
    // There is no superscript mark: the elements are kept as raw inline HTML
    // (an atom, so they do not show up in textContent) and must be saved back.
    const md = htmlToMarkdown("<p>E = mc<sup>2</sup>, H<sub>2</sub>O</p>");
    const doc = PMNode.fromJSON(schema, markdown.parse(md));
    const saved = markdown.serialize(doc.toJSON() as never);
    expect(saved).toContain("<sup>2</sup>");
    expect(saved).toContain("<sub>2</sub>");
  });
});
