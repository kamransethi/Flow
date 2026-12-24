/**
 * Tests for pure CSS/HTML generation in features/exportStyles.ts.
 */

import {
  buildExportHTML,
  getPdfStyles,
  getDocxStyles,
  getDocxDocumentOptions,
} from "../../features/exportStyles";

describe("buildExportHTML", () => {
  it("wraps content in HTML document structure", () => {
    const html = buildExportHTML("<p>Hello</p>", "light", "pdf");
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("<p>Hello</p>");
    expect(html).toContain("<style>");
  });

  it("uses PDF styles when format is pdf", () => {
    const html = buildExportHTML("", "light", "pdf");
    const styles = getPdfStyles("light");
    expect(html).toContain(styles);
  });

  it("uses docx styles when format is docx", () => {
    const html = buildExportHTML("", "light", "docx");
    const styles = getDocxStyles("light");
    expect(html).toContain(styles);
  });

  it("converts newlines inside <pre> to <br> for docx (html-to-docx doesn't honor white-space: pre)", () => {
    const contentHtml =
      '<pre><code class="language-text">line one\nline two\nline three</code></pre>';
    const html = buildExportHTML(contentHtml, "light", "docx");
    expect(html).toContain(
      '<pre><code class="language-text">line one<br>line two<br>line three</code></pre>',
    );
    expect(html).not.toMatch(/<pre[^]*?\n[^]*?<\/pre>/);
  });

  it("leaves newlines outside <pre> blocks untouched for docx", () => {
    const contentHtml =
      "<p>before</p>\n<pre><code>a\nb</code></pre>\n<p>after</p>";
    const html = buildExportHTML(contentHtml, "light", "docx");
    expect(html).toContain("<p>before</p>\n");
    expect(html).toContain("<pre><code>a<br>b</code></pre>");
  });

  it("does not touch <pre> newlines for pdf format", () => {
    const contentHtml = "<pre><code>a\nb</code></pre>";
    const html = buildExportHTML(contentHtml, "light", "pdf");
    expect(html).toContain("<pre><code>a\nb</code></pre>");
  });
});

describe("getPdfStyles", () => {
  it("returns a string for light theme", () => {
    const css = getPdfStyles("light");
    expect(typeof css).toBe("string");
    expect(css.length).toBeGreaterThan(50);
  });

  it("returns a different string for dark theme", () => {
    expect(getPdfStyles("dark")).not.toBe(getPdfStyles("light"));
  });
});

describe("getDocxStyles", () => {
  it("returns a string for light theme", () => {
    const css = getDocxStyles("light");
    expect(typeof css).toBe("string");
    expect(css.length).toBeGreaterThan(50);
  });

  it("returns a different string for dark theme", () => {
    expect(getDocxStyles("dark")).not.toBe(getDocxStyles("light"));
  });
});

describe("getDocxDocumentOptions", () => {
  it("returns an object containing the title", () => {
    const opts = getDocxDocumentOptions("My Document") as Record<
      string,
      unknown
    >;
    expect(typeof opts).toBe("object");
    expect(JSON.stringify(opts)).toContain("My Document");
  });

  it("returns an object for an empty title", () => {
    const opts = getDocxDocumentOptions("");
    expect(typeof opts).toBe("object");
  });
});
