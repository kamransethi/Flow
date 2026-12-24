import {
  isAllowedPdfExternalUrl,
  isPdfHref,
  isRemoteHref,
  parsePdfFragment,
  splitHref,
} from "../../shared/pdfLink";

describe("splitHref", () => {
  it("splits at the first #", () => {
    expect(splitHref("a.pdf#page=3")).toEqual({
      path: "a.pdf",
      fragment: "page=3",
    });
    expect(splitHref("a.pdf")).toEqual({ path: "a.pdf", fragment: "" });
    expect(splitHref("a.pdf#x#y")).toEqual({ path: "a.pdf", fragment: "x#y" });
  });
});

describe("isPdfHref", () => {
  it.each([
    ["docs/report.pdf", true],
    ["docs/REPORT.PDF", true],
    ["report.pdf#page=2", true],
    ["report.pdf?download=1#page=2", true],
    ["<my report.pdf>", true],
    ["report.pdfx", false],
    ["notes.md#pdf", false],
    ["image.png", false],
  ])("%s -> %s", (href, expected) => {
    expect(isPdfHref(href)).toBe(expected);
  });
});

describe("isRemoteHref", () => {
  it("detects http(s) only", () => {
    expect(isRemoteHref("https://x.org/a.pdf")).toBe(true);
    expect(isRemoteHref("HTTP://x.org/a.pdf")).toBe(true);
    expect(isRemoteHref("./a.pdf")).toBe(false);
    expect(isRemoteHref("file:///a.pdf")).toBe(false);
  });
});

describe("parsePdfFragment", () => {
  it("parses page, zoom, nameddest and search", () => {
    expect(
      parsePdfFragment("page=3&zoom=150&nameddest=intro&search=risk"),
    ).toEqual({
      page: 3,
      zoom: "150",
      nameddest: "intro",
      search: "risk",
    });
  });

  it("accepts a leading #", () => {
    expect(parsePdfFragment("#page=7")).toEqual({ page: 7 });
  });

  it("is case-insensitive on keys", () => {
    expect(parsePdfFragment("PAGE=2")).toEqual({ page: 2 });
  });

  it.each([
    "page=0",
    "page=-1",
    "page=1.5",
    "page=abc",
    "page=999999",
    "page=",
  ])("drops invalid page %s", (fragment) => {
    expect(parsePdfFragment(fragment)).toEqual({});
  });

  it("accepts keyword zooms and rejects junk", () => {
    expect(parsePdfFragment("zoom=page-fit")).toEqual({ zoom: "page-fit" });
    expect(parsePdfFragment("zoom=150,10,20")).toEqual({ zoom: "150,10,20" });
    expect(parsePdfFragment("zoom=javascript:alert(1)")).toEqual({});
  });

  it("decodes percent escapes and survives malformed ones", () => {
    expect(parsePdfFragment("search=note%20search")).toEqual({
      search: "note search",
    });
    expect(parsePdfFragment("search=100%")).toEqual({ search: "100%" });
  });

  it("ignores unknown keys and bare tokens", () => {
    expect(parsePdfFragment("toolbar=0&foo&page=2")).toEqual({ page: 2 });
    expect(parsePdfFragment("")).toEqual({});
  });
});

describe("isAllowedPdfExternalUrl", () => {
  it.each([
    ["https://example.com", true],
    ["http://example.com/a?b=1", true],
    ["mailto:a@b.com", true],
    ["file:///etc/passwd", false],
    ["javascript:alert(1)", false],
    ["data:text/html,hi", false],
    ["vscode://x/y", false],
    ["not a url", false],
  ])("%s -> %s", (url, expected) => {
    expect(isAllowedPdfExternalUrl(url)).toBe(expected);
  });
});
