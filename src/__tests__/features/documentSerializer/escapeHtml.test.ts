import { escapeHtml } from "../../../features/documentSerializer/renderers/markUtils";

describe("escapeHtml (documentSerializer, 4-entity)", () => {
  it("escapes &, <, >, and \" but leaves ' unescaped", () => {
    expect(escapeHtml(`& < > " '`)).toBe("&amp; &lt; &gt; &quot; '");
  });

  it("leaves plain text unchanged", () => {
    expect(escapeHtml("hello world")).toBe("hello world");
  });
});
