import { emitOfkFenceInfo, parseOfkFenceInfo } from "../../shared/ofkFenceInfo";

describe("parseOfkFenceInfo (spec 168)", () => {
  it("parses a bare ofk fence", () => {
    expect(parseOfkFenceInfo("ofk")).toEqual({ view: null, extras: [] });
    expect(parseOfkFenceInfo("  OFK  ")).toEqual({
      view: null,
      extras: [],
      lang: "OFK",
    });
  });

  it("parses a view with spaces and a colon", () => {
    expect(parseOfkFenceInfo('ofk view="Overview: Shop"')).toEqual({
      view: "Overview: Shop",
      extras: [],
    });
  });

  it("unescapes quotes and backslashes", () => {
    expect(parseOfkFenceInfo('ofk view="a \\"b\\" \\\\ c"')?.view).toBe(
      'a "b" \\ c',
    );
  });

  it("keeps unknown words in order", () => {
    expect(parseOfkFenceInfo('ofk foo view="X" bar=1')).toEqual({
      view: "X",
      extras: ["foo", "bar=1"],
    });
  });

  it("returns null for other languages", () => {
    expect(parseOfkFenceInfo("mermaid")).toBeNull();
    expect(parseOfkFenceInfo("")).toBeNull();
    expect(parseOfkFenceInfo("ofkx")).toBeNull();
  });

  it("treats an unterminated view as the rest of the line", () => {
    expect(parseOfkFenceInfo('ofk view="open')?.view).toBe("open");
  });
});

describe("emitOfkFenceInfo", () => {
  it("emits the bare info string", () => {
    expect(emitOfkFenceInfo({ view: null, extras: [] })).toBe("ofk");
  });

  it("escapes quotes and backslashes", () => {
    expect(emitOfkFenceInfo({ view: 'a "b" \\', extras: ["foo"] })).toBe(
      'ofk view="a \\"b\\" \\\\" foo',
    );
  });

  it.each([
    "ofk",
    'ofk view="Overview: Shop"',
    'ofk view=""',
    'ofk view="" keep=1',
    "OFK",
    'Ofk view="X" extra',
    'ofk view="a \\"q\\" \\\\" keep=1 other',
  ])("round-trips %s", (info) => {
    const parsed = parseOfkFenceInfo(info);
    expect(parsed).not.toBeNull();
    expect(emitOfkFenceInfo(parsed!)).toBe(info);
  });

  it("keeps an empty view distinct from no view", () => {
    expect(parseOfkFenceInfo('ofk view=""')?.view).toBe("");
    expect(emitOfkFenceInfo({ view: "", extras: [] })).toBe('ofk view=""');
  });
});
