/** @jest-environment jsdom */

/**
 * Save fidelity through the real save path: parse under the production
 * extension set, then `getEditorMarkdownForSync` — what the editor writes to
 * disk (spec 135; earlier this called the `sanitizeSerializedMarkdown`
 * fallback). Each case here was a verified data-loss or rewrite bug on save.
 */

import { getEditorMarkdownForSync } from "../../webview/utils/markdownSerialization";
import { makeSyncEditor } from "../helpers/syncSaveEditor";

function save(md: string): string {
  return getEditorMarkdownForSync(makeSyncEditor(md).editor as never);
}

describe("markdown save fidelity", () => {
  describe("task lists with block children (C-14)", () => {
    it("keeps a nested task list on its own indented line", () => {
      const md = "- [x] Task done\n  - [ ] Nested task\n- [ ] Next";
      expect(save(md)).toBe(md);
    });

    it("keeps a continuation paragraph inside the task item", () => {
      const out = save("- [ ] Parent\n\n  More text\n- [ ] Other");
      expect(out).not.toContain("ParentMore");
      expect(out).toMatch(/- \[ \] Parent\n\n {2}More text\n/);
      expect(out).toContain("- [ ] Other");
    });
  });

  describe("tables (C-15)", () => {
    it("preserves column alignment in the separator row", () => {
      const md = "| L | C | R |\n| :--- | :---: | ---: |\n| a | b | c |";
      const out = save(md);
      expect(out).toMatch(/\|\s*:-+\s*\|\s*:-+:\s*\|\s*-+:\s*\|/);
      expect(out).toMatch(/\|\s*a\s*\|\s*b\s*\|\s*c\s*\|/);
    });

    it("still writes plain --- for tables without alignment", () => {
      const out = save("| A | B |\n| --- | --- |\n| 1 | 2 |");
      expect(out).toMatch(/\|\s*-+\s*\|\s*-+\s*\|/);
      expect(out).not.toContain(":-");
    });

    it("writes underline inside a table cell as <u>", () => {
      const out = save("| A |\n| --- |\n| <u>x</u> |");
      expect(out).toContain("<u>x</u>");
      expect(out).not.toContain("++x++");
    });
  });

  it("keeps valid named HTML entities as written", () => {
    const md = "Copyright &copy; 2026 &amp; more &nbsp;&rarr;";
    expect(save(md)).toBe(md);
  });

  it("keeps a double-escaped entity literal", () => {
    // `&amp;lt;` renders as the text "&lt;" and must not become `<`.
    expect(save("a &amp;lt; b &amp;amp;")).toBe("a &amp;lt; b &amp;amp;");
  });

  it("does not touch entity-like text inside code", () => {
    expect(save("`&amp;copy;`")).toBe("`&amp;copy;`");
  });

  it("keeps an image title", () => {
    const md = '![alt](https://example.com/a.png "the title")';
    expect(save(md)).toBe(md);
  });

  it("keeps angle-bracket image paths with spaces", () => {
    const md = "![alt](<images/my pic.png>)";
    expect(save(md)).toBe(md);
  });

  it("keeps block <details> content inside the element", () => {
    const md =
      "<details>\n<summary>More</summary>\n\nHidden text\n\n</details>\n\nAfter";
    const out = save(md);
    const open = out.indexOf("<details>");
    const close = out.indexOf("</details>");
    const hidden = out.indexOf("Hidden text");
    expect(open).toBeGreaterThanOrEqual(0);
    expect(hidden).toBeGreaterThan(open);
    expect(close).toBeGreaterThan(hidden);
    expect(out).toContain("<summary>More</summary>");
    expect(out.trimEnd().endsWith("After")).toBe(true);
    expect(out).toBe(md);
  });

  it("keeps nested <details> verbatim", () => {
    const md =
      "<details>\n<summary>A</summary>\n\n<details>\n<summary>B</summary>\n\nInner\n\n</details>\n\nOuter\n\n</details>\n\nAfter";
    expect(save(md)).toBe(md);
  });

  it("adds no blank line after a raw HTML block", () => {
    const md = "<table><tr><td>a</td></tr></table>\n\nAfter";
    expect(save(md)).toBe(md);
  });

  it("keeps footnote references and definitions verbatim", () => {
    const md = "Text[^1]\n\n[^1]: Note";
    expect(save(md)).toBe(md);
  });

  it("keeps multiple footnotes with an indented continuation", () => {
    const md =
      "A[^a] and B[^note].\n\n[^a]: First\n\n[^note]: Second line\n\n    Indented more";
    expect(save(md)).toBe(md);
  });

  it("still resolves ordinary reference-style links", () => {
    const out = save("See [docs][d].\n\n[d]: https://example.com");
    expect(out).toContain("[docs](https://example.com)");
  });

  describe("inline HTML that already round-trips", () => {
    it.each([
      "Press <kbd>Ctrl</kbd>+<kbd>C</kbd> now.",
      "a <mark>hi</mark> b",
      "x<sup>2</sup>",
    ])("%s", (md) => {
      expect(save(md)).toBe(md);
    });
  });
});
