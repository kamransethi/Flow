import {
  MAX_PASTED_PATHS,
  isImagePath,
  parsePastedPathList,
} from "../../shared/pastedPaths";

describe("parsePastedPathList", () => {
  it.each([
    ["/Users/me/project/docs/report.pdf"],
    ["docs/report.pdf"],
    ["report.pdf"],
    ["My Report.pdf"],
    ["C:\\Users\\me\\report.pdf"],
    ["docs\\report.pdf"],
    ["file:///Users/me/report.pdf"],
    ["\\\\server\\share\\report.pdf"],
  ])("accepts a single path: %s", (text) => {
    expect(parsePastedPathList(text)).toEqual([text]);
  });

  it("accepts one path per line, ignoring blank lines and CRLF", () => {
    expect(parsePastedPathList("a/one.md\r\n\r\nb/two.md\n")).toEqual([
      "a/one.md",
      "b/two.md",
    ]);
  });

  it("strips the quotes some shells add", () => {
    expect(parsePastedPathList('"/a b/c.md"')).toEqual(["/a b/c.md"]);
  });

  it.each([
    [""],
    ["   \n  "],
    ["just some words"],
    ["https://example.com/a.md"],
    ["a/one.md\nnot a path"],
    ["col1\tcol2/x.md"],
    ["a/one.md\u0000"],
    ["<b>x</b>"],
    ["a/b?.md"],
  ])("rejects %j", (text) => {
    expect(parsePastedPathList(text)).toBeNull();
  });

  it("rejects more than the maximum number of lines", () => {
    const many = Array.from(
      { length: MAX_PASTED_PATHS + 1 },
      (_, i) => `a/${i}.md`,
    ).join("\n");
    expect(parsePastedPathList(many)).toBeNull();
  });
});

describe("isImagePath", () => {
  it("recognises image extensions case-insensitively", () => {
    expect(isImagePath("a/b.PNG")).toBe(true);
    expect(isImagePath("a/b.md")).toBe(false);
  });
});
