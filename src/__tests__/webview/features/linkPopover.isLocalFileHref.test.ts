import { isLocalFileHref } from "../../../webview/features/linkPopover";

describe("isLocalFileHref", () => {
  it("treats relative markdown and non-markdown paths as local", () => {
    expect(isLocalFileHref("./report.pdf")).toBe(true);
    expect(isLocalFileHref("../data/notes.csv")).toBe(true);
    expect(isLocalFileHref("sibling.md")).toBe(true);
    expect(isLocalFileHref("./image.png")).toBe(true);
  });

  it("rejects external URLs and app-scheme links", () => {
    expect(isLocalFileHref("http://example.com")).toBe(false);
    expect(isLocalFileHref("https://example.com/x.pdf")).toBe(false);
    expect(isLocalFileHref("mailto:a@b.com")).toBe(false);
    expect(isLocalFileHref("webexteams://im?space=abc")).toBe(false);
    expect(isLocalFileHref("obsidian://open?vault=Notes")).toBe(false);
  });

  it("rejects anchor-only hrefs", () => {
    expect(isLocalFileHref("#heading")).toBe(false);
  });

  it("still treats Windows drive-letter paths as local, not as a one-letter scheme", () => {
    expect(isLocalFileHref("C:\\Users\\me\\file.md")).toBe(true);
    expect(isLocalFileHref("C:/Users/me/file.md")).toBe(true);
  });
});
