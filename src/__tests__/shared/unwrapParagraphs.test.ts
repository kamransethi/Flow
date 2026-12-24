/** @jest-environment node */
import { unwrapParagraphs } from "../../shared/unwrapParagraphs";

const un = (s: string) => unwrapParagraphs(s).text;

describe("unwrapParagraphs", () => {
  it("joins a wrapped paragraph into one line", () => {
    expect(un("one two\nthree four\nfive\n")).toBe("one two three four five\n");
  });

  it("counts joined paragraphs and reports unchanged input", () => {
    expect(unwrapParagraphs("a\nb\n\nc\nd\n").paragraphsChanged).toBe(2);
    const same = unwrapParagraphs("a b\n\n# H\n");
    expect(same.paragraphsChanged).toBe(0);
    expect(same.text).toBe("a b\n\n# H\n");
  });

  it("keeps the break between paragraphs", () => {
    expect(un("a\nb\n\nc\nd\n")).toBe("a b\n\nc d\n");
  });

  it("keeps hard breaks (two spaces or backslash)", () => {
    expect(un("a  \nb\nc\n")).toBe("a  \nb c\n");
    expect(un("a\\\nb\nc\n")).toBe("a\\\nb c\n");
  });

  it("drops trailing spaces before a joined newline", () => {
    expect(un("a \nb\n")).toBe("a b\n");
  });

  it("unwraps inside list items and keeps the marker", () => {
    expect(un("- first item\n  continues here\n- second\n")).toBe(
      "- first item continues here\n- second\n",
    );
    expect(un("1. one\n   two\n   three\n")).toBe("1. one two three\n");
  });

  it("unwraps inside blockquotes and drops the continuation markers", () => {
    expect(un("> a\n> b\n> c\n")).toBe("> a b c\n");
  });

  it("keeps a GitHub alert marker on its own line", () => {
    expect(un("> [!NOTE]\n> first\n> second\n")).toBe(
      "> [!NOTE]\n> first second\n",
    );
  });

  it("keeps a line that holds only an HTML tag on its own line", () => {
    expect(un("a\nb\n</wrapper>\n")).toBe("a b\n</wrapper>\n");
  });

  it("leaves fenced and indented code alone", () => {
    const src = "```ts\nconst a = 1;\nconst b = 2;\n```\n\n    x\n    y\n";
    expect(un(src)).toBe(src);
  });

  it("leaves tables, headings, rules and HTML blocks alone", () => {
    const src =
      "# Title\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n---\n\n<div>\nx\ny\n</div>\n";
    expect(un(src)).toBe(src);
  });

  it("leaves frontmatter alone and still unwraps the body", () => {
    expect(un("---\ntitle: T\ntags: [a]\n---\n\nbody one\nbody two\n")).toBe(
      "---\ntitle: T\ntags: [a]\n---\n\nbody one body two\n",
    );
  });

  it("leaves a setext heading alone", () => {
    const src = "Title\n=====\n\ntext\n";
    expect(un(src)).toBe(src);
  });

  it("keeps CRLF endings on untouched newlines", () => {
    expect(un("a\r\nb\r\n\r\nc\r\nd\r\n")).toBe("a b\r\n\r\nc d\r\n");
  });

  it("keeps inline markup, links and code spans intact", () => {
    expect(un("see [the\ndocs](http://x.y) and `a\nb` **bold\ntext**\n")).toBe(
      "see [the docs](http://x.y) and `a b` **bold text**\n",
    );
  });

  it("is idempotent", () => {
    const once = un("a\nb\n\n- c\n  d\n\n> e\n> f\n");
    expect(un(once)).toBe(once);
  });

  it("keeps a trailing text without a final newline", () => {
    expect(un("a\nb")).toBe("a b");
  });
});
