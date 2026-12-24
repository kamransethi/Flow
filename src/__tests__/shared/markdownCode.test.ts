import { describe, expect, it } from "@jest/globals";
import {
  findCodeRanges,
  findFencedBlocks,
  maskMarkdownCode,
  rewriteOutsideCode,
} from "../../shared/markdownCode";

describe("maskMarkdownCode", () => {
  it("blanks inline spans and keeps length", () => {
    const src = "a `[[x]]` b [[y]]";
    const out = maskMarkdownCode(src);
    expect(out).toHaveLength(src.length);
    expect(out).toBe(`a ${" ".repeat(7)} b [[y]]`);
  });

  it("handles longer fences around a backtick", () => {
    expect(maskMarkdownCode("``a ` b`` [[y]]")).toBe("          [[y]]");
    expect(maskMarkdownCode("``a ` [[h]]`` [[s]]")).toContain("[[s]]");
    expect(maskMarkdownCode("``a ` [[h]]`` [[s]]")).not.toContain("[[h]]");
  });

  it("leaves unmatched backticks and escaped backticks alone", () => {
    expect(maskMarkdownCode("it`s [[a]]")).toBe("it`s [[a]]");
    expect(maskMarkdownCode("\\`[[a]]\\`")).toBe("\\`[[a]]\\`");
  });

  it("masks backtick and tilde fences, preserving line breaks", () => {
    const src = "[[a]]\n```ts\n[[b]]\n```\n~~~\n[[c]]\n~~~\n[[d]]";
    const out = maskMarkdownCode(src);
    expect(out.split("\n")).toHaveLength(src.split("\n").length);
    expect(out).toContain("[[a]]");
    expect(out).toContain("[[d]]");
    expect(out).not.toContain("[[b]]");
    expect(out).not.toContain("[[c]]");
  });

  it("closes a fence only on the same char and at least the same length", () => {
    const src = "````md\n```\n[[in]]\n```\n````\n[[out]]";
    const out = maskMarkdownCode(src);
    expect(out).not.toContain("[[in]]");
    expect(out).toContain("[[out]]");
    expect(maskMarkdownCode("~~~\n```\n[[in]]\n~~~\n[[out]]")).not.toContain(
      "[[in]]",
    );
  });

  it("runs an unclosed fence to the end of the document", () => {
    expect(maskMarkdownCode("[[a]]\n```\n[[b]]\n[[c]]")).toBe(
      "[[a]]\n   \n     \n     ",
    );
  });

  it("handles fences in lists and blockquotes, and CRLF", () => {
    expect(
      maskMarkdownCode("- item\n  ```\n  [[x]]\n  ```\n[[y]]"),
    ).not.toContain("[[x]]");
    expect(maskMarkdownCode("> ```\n> [[x]]\n> ```\n[[y]]")).not.toContain(
      "[[x]]",
    );
    const crlf = maskMarkdownCode("```\r\n[[x]]\r\n```\r\n[[y]]");
    expect(crlf).not.toContain("[[x]]");
    expect(crlf).toContain("[[y]]");
  });

  it("does not treat a backtick inline run starting a line as a fence", () => {
    expect(maskMarkdownCode("```x``` [[a]]")).toContain("[[a]]");
  });
});

describe("findCodeRanges", () => {
  it("returns nothing for plain text", () => {
    expect(findCodeRanges("no code here")).toEqual([]);
  });
});

describe("rewriteOutsideCode", () => {
  const swap = (s: string) => s.replace(/\[\[old\]\]/g, "[[new]]");

  it("rewrites only text outside code", () => {
    const src = "`[[old]]` [[old]]\n```\n[[old]]\n```\n";
    expect(rewriteOutsideCode(src, swap)).toBe(
      "`[[old]]` [[new]]\n```\n[[old]]\n```\n",
    );
  });

  it("still matches a link whose text contains a code span", () => {
    const src = "[`code`](./old.md) `[a](./old.md)`";
    const out = rewriteOutsideCode(src, (s) =>
      s.replace(/\]\(\.\/old\.md\)/g, "](./new.md)"),
    );
    expect(out).toBe("[`code`](./new.md) `[a](./old.md)`");
  });

  it("is identity when there is no code", () => {
    expect(rewriteOutsideCode("[[old]]", swap)).toBe("[[new]]");
  });
});

describe("findFencedBlocks (spec 166)", () => {
  it("returns each fence's language, opening line, body start and body", () => {
    const src = [
      "---",
      "title: x",
      "---",
      "```mermaid",
      "flowchart TD",
      "  A-->B",
      "```",
      "text",
      "~~~~ drawing extra",
      "{}",
      "~~~~",
    ].join("\n");
    expect(findFencedBlocks(src)).toEqual([
      {
        lang: "mermaid",
        info: "mermaid",
        openLine: 3,
        bodyStartLine: 4,
        body: "flowchart TD\n  A-->B",
      },
      {
        lang: "drawing",
        info: "drawing extra",
        openLine: 8,
        bodyStartLine: 9,
        body: "{}",
      },
    ]);
  });

  it("keeps the whole info string, trimmed and case as written (spec 168)", () => {
    const src = '```ofk view="Overview: Shop"  \nA -> B\n```';
    expect(findFencedBlocks(src)).toEqual([
      {
        lang: "ofk",
        info: 'ofk view="Overview: Shop"',
        openLine: 0,
        bodyStartLine: 1,
        body: "A -> B",
      },
    ]);
  });

  it("needs a closing fence at least as long, of the same character", () => {
    const src = "````Mermaid\na\n```\nb\n````\nafter";
    expect(findFencedBlocks(src)).toEqual([
      {
        lang: "mermaid",
        info: "Mermaid",
        openLine: 0,
        bodyStartLine: 1,
        body: "a\n```\nb",
      },
    ]);
  });

  it("strips CRLF line ends and blockquote markers on fence lines", () => {
    expect(findFencedBlocks("> ```mermaid\r\nx\r\n> ```\r\n")).toEqual([
      {
        lang: "mermaid",
        info: "mermaid",
        openLine: 0,
        bodyStartLine: 1,
        body: "x",
      },
    ]);
  });

  it("runs an unclosed fence to the end; a fence without info has an empty lang", () => {
    expect(findFencedBlocks("```\na\nb")).toEqual([
      { lang: "", info: "", openLine: 0, bodyStartLine: 1, body: "a\nb" },
    ]);
  });

  it("ignores inline code that looks like a fence", () => {
    expect(findFencedBlocks("``` `x` ```\nplain")).toEqual([]);
  });
});
