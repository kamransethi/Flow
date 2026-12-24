import { describe, expect, it } from "@jest/globals";
import { parseMarkdownFile } from "../../../core/graph/indexer";
import { maskMarkdownCode } from "../../../shared/markdownCode";
import { rewriteMarkdownLinksCounted } from "../../../core/graph/markdownLinkRename";

const parse = (md: string) => parseMarkdownFile(md, "docs/note.md");
const targets = (md: string) => parse(md).links.map((l) => l.target);

describe("indexer: line endings", () => {
  it("finds the H1 title and reference definitions in CRLF files", () => {
    const doc = parse("# Title\r\n\r\n[a]: ./x.md\r\n");
    expect(doc.title).toBe("Title");
    expect(doc.links.map((l) => l.target)).toEqual(["docs/x.md"]);
  });
});

describe("indexer: external targets are not links", () => {
  it("ignores any URL scheme and protocol-relative links", () => {
    expect(
      targets(
        "# T\n\n[c](tel:+123) [f](ftp://h/f.md) [v](vscode://x/y) [j](javascript:void(0)) [p](//cdn/x.md)\n",
      ),
    ).toEqual([]);
  });

  it("still indexes relative paths, including ones with a colon-free name", () => {
    expect(targets("# T\n\n[a](./a.md) [b](sub/b.md)\n")).toEqual([
      "docs/a.md",
      "docs/sub/b.md",
    ]);
  });
});

describe("indexer: frontmatter relationships", () => {
  it("indexes an unquoted [[wikilink]] value once, at its real line", () => {
    const links = parse("---\nmentor_of: [[Alice]]\n---\n# T\n").links;
    expect(links.map((l) => [l.target, l.lineNumber])).toEqual([["alice", 2]]);
  });

  it("does not double-count a quoted value", () => {
    expect(targets('---\nrel: "[[A]]"\n---\n# T\n')).toEqual(["a"]);
  });
});

describe("indexer: titles", () => {
  it("uses the plain text of an H1", () => {
    expect(parse("# My *Title* with `code`\n").title).toBe(
      "My Title with code",
    );
    expect(parse("# Title #\n").title).toBe("Title");
  });

  it("reads a setext H1", () => {
    expect(parse("Title\n=====\n\nbody\n").title).toBe("Title");
  });

  it("keeps a real trailing quote in a frontmatter title", () => {
    expect(parse("---\ntitle: 'He said \"hi\"'\n---\n# T\n").title).toBe(
      'He said "hi"',
    );
  });

  it("strips a matched surrounding quote pair only", () => {
    expect(parse("---\ntitle: \"'x'\"\n---\n").title).toBe("x");
  });
});

describe("indexer: HTML", () => {
  it("ignores comments", () => {
    expect(targets("# T\n\n<!-- [[hidden]] [x](h.md) -->\n")).toEqual([]);
    expect(targets("# T\n\n<!--\n[[hidden]]\n-->\n[[shown]]\n")).toEqual([
      "shown",
    ]);
  });

  it("ignores data-src / data-href but keeps src / href", () => {
    expect(
      targets('# T\n\n<img data-src="lazy.png"><a data-href="x.md">\n'),
    ).toEqual([]);
    expect(targets('# T\n\n<img src = "p.png">\n')).toEqual(["p.png"]);
  });
});

describe("indexer: parentheses in paths", () => {
  it("keeps one balanced level", () => {
    expect(targets("# T\n\n[a](x_(1).md)\n")).toEqual(["docs/x_(1).md"]);
  });

  it("rename rewrites such a link whole", () => {
    const { content, replacements } = rewriteMarkdownLinksCounted(
      "[a](./x_(1).md)\n",
      "/w/n.md",
      "/w/x_(1).md",
      "/w/y.md",
    );
    expect(replacements).toBe(1);
    expect(content).toBe("[a](./y.md)\n");
  });
});

describe("maskMarkdownCode htmlComments", () => {
  it("blanks comments after code, so a shown <!-- is not a comment", () => {
    const out = maskMarkdownCode("`<!--` [[a]] <!-- [[b]] -->", {
      htmlComments: true,
    });
    expect(out).toContain("[[a]]");
    expect(out).not.toContain("[[b]]");
  });

  it("leaves comments alone by default", () => {
    expect(maskMarkdownCode("<!-- [[b]] -->")).toContain("[[b]]");
  });
});
