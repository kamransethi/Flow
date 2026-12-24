import { decodeHtmlEntities } from "../../shared/htmlEntities";

describe("decodeHtmlEntities", () => {
  it("decodes the standard XML/HTML entities", () => {
    expect(decodeHtmlEntities("Architecture &amp; Constraints")).toBe(
      "Architecture & Constraints",
    );
    expect(decodeHtmlEntities("&lt;tag&gt;")).toBe("<tag>");
    expect(decodeHtmlEntities("&quot;quoted&quot;")).toBe('"quoted"');
    expect(decodeHtmlEntities("it&#39;s / it&apos;s")).toBe("it's / it's");
  });

  it("decodes numeric character references", () => {
    expect(decodeHtmlEntities("&#8212;")).toBe("—");
  });

  it("leaves plain text untouched", () => {
    expect(decodeHtmlEntities("Plain Title")).toBe("Plain Title");
  });

  it("handles empty input", () => {
    expect(decodeHtmlEntities("")).toBe("");
  });
});
