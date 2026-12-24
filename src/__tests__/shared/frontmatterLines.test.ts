/** @jest-environment node */
import { frontmatterLineCount } from "../../shared/frontmatterLines";

describe("frontmatterLineCount", () => {
  it("is 0 without frontmatter", () => {
    expect(frontmatterLineCount("# Title\n\nBody\n")).toBe(0);
    expect(frontmatterLineCount("")).toBe(0);
  });

  it("counts the fences and the blank lines after them", () => {
    expect(frontmatterLineCount("---\ntitle: A\n---\n# T\n")).toBe(3);
    expect(frontmatterLineCount("---\ntitle: A\n---\n\n\n# T\n")).toBe(5);
  });

  it("handles CRLF", () => {
    expect(frontmatterLineCount("---\r\na: 1\r\n---\r\n# T\r\n")).toBe(3);
  });

  it("ignores a --- that is not at the very top", () => {
    expect(frontmatterLineCount("# T\n\n---\nnot: frontmatter\n---\n")).toBe(0);
  });
});
