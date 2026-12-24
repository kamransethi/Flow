import { describe, expect, it } from "@jest/globals";
import { parseMarkdownFile } from "../../../core/graph/indexer";

const targets = (md: string) =>
  parseMarkdownFile(md, "note.md").links.map((l) => l.target);

describe("indexer ignores links inside inline code spans", () => {
  it("skips a wikilink written in backticks", () => {
    expect(targets("# N\n\nWrite `![[doc]]` or `[[other]]` here.\n")).toEqual(
      [],
    );
  });

  it("skips markdown links in backticks but keeps real ones on the same line", () => {
    expect(targets("# N\n\n`[a](x.md)` and [[real]] and [b](y.md)\n")).toEqual([
      "real",
      "y.md",
    ]);
  });

  it("handles double-backtick spans containing a backtick", () => {
    expect(targets("# N\n\n``a ` [[hidden]]`` [[shown]]\n")).toEqual(["shown"]);
  });

  it("leaves an unmatched backtick alone", () => {
    expect(targets("# N\n\nit`s [[shown]]\n")).toEqual(["shown"]);
  });

  it("keeps the original line as link context", () => {
    const [link] = parseMarkdownFile("# N\n\n`x` [[real]]\n", "n.md").links;
    expect(link.context).toBe("`x` [[real]]");
  });
});
