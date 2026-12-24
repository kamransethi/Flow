import {
  createIgnoreMatcher,
  parseIgnoreList,
} from "../../shared/ignorePatterns";

const m = (text: string, ci = false) =>
  createIgnoreMatcher(text, { caseInsensitive: ci }).match;

describe("parseIgnoreList", () => {
  it("skips comments and blank lines without reporting them", () => {
    const { rules, skipped } = parseIgnoreList("# c\n\n  \na/\n");
    expect(rules).toHaveLength(1);
    expect(rules[0]).toMatchObject({
      raw: "a/",
      dirOnly: true,
      negated: false,
      anchored: false,
      line: 4,
    });
    expect(skipped).toEqual([]);
  });

  it("reports malformed lines and keeps the rest", () => {
    const { rules, skipped } = parseIgnoreList("[\n!\ngood/\n[abc");
    expect(rules.map((r) => r.raw)).toEqual(["good/"]);
    expect(skipped.map((s) => s.line)).toEqual([1, 2, 4]);
    expect(skipped[0].reason).toMatch(/character class/);
    expect(skipped[1].reason).toMatch(/empty pattern/);
  });
});

describe("createIgnoreMatcher", () => {
  it("ignores nothing for empty text", () => {
    expect(m("")("a/b.md").ignored).toBe(false);
  });

  it("name/ matches a folder at any depth including children", () => {
    const match = m("dist/");
    expect(match("dist/a.md")).toEqual({ ignored: true, pattern: "dist/" });
    expect(match("x/y/dist/z/a.md").ignored).toBe(true);
    expect(match("distant/a.md").ignored).toBe(false);
    expect(match("dist").ignored).toBe(false); // a file named dist
  });

  it("/name/ matches only at the root", () => {
    const match = m("/docs/");
    expect(match("docs/a.md").ignored).toBe(true);
    expect(match("x/docs/a.md").ignored).toBe(false);
  });

  it("* stays within a segment, ? is one char", () => {
    const match = m("*.draft.md\na/*.md\nf?.md");
    expect(match("x/y/n.draft.md").ignored).toBe(true);
    expect(match("a/n.md").ignored).toBe(true);
    expect(match("a/b/n.md").ignored).toBe(false);
    expect(match("fa.md").ignored).toBe(true);
    expect(match("fab.md").ignored).toBe(false);
  });

  it("** spans segments", () => {
    const match = m("a/**/b.md\n**/x.md");
    expect(match("a/b.md").ignored).toBe(true);
    expect(match("a/1/2/b.md").ignored).toBe(true);
    expect(match("q/r/x.md").ignored).toBe(true);
    expect(match("a/1/c.md").ignored).toBe(false);
  });

  it("! re-includes and the last matching rule wins", () => {
    const match = m("*.md\n!keep.md");
    expect(match("a.md").ignored).toBe(true);
    expect(match("keep.md").ignored).toBe(false);
    expect(m("!keep.md\n*.md")("keep.md").ignored).toBe(true);
  });

  it("a file in an excluded folder is only re-included with the folder", () => {
    expect(m("docs/\n!docs/keep.md")("docs/keep.md").ignored).toBe(true);
    const match = m("docs/\n!docs/\n!docs/keep.md");
    expect(match("docs/keep.md").ignored).toBe(false);
  });

  it("tolerates CRLF and backslash paths", () => {
    const match = m("dist/\r\nout/\r\n");
    expect(match("out\\a.md").ignored).toBe(true);
    expect(match("dist/a.md").pattern).toBe("dist/");
  });

  it("compares case-insensitively when asked", () => {
    expect(m("Docs/")("docs/a.md").ignored).toBe(false);
    expect(m("Docs/", true)("docs/a.md").ignored).toBe(true);
  });
});
