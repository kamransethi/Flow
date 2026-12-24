/**
 * Spec 105 (webview-architecture-consolidation) User Story 5: this is the
 * single webview-side escapeHtml implementation, replacing 5 duplicated
 * (and inconsistently entity-complete) copies across fileLinks.ts,
 * editorUtils.ts, CommandRegistry.ts, tableClipboard.ts, and
 * confirmation.ts.
 */
import { escapeHtml } from "../../../webview/utils/escapeHtml";

describe("escapeHtml (webview)", () => {
  it("escapes all 5 HTML-unsafe characters", () => {
    expect(escapeHtml(`& < > " '`)).toBe("&amp; &lt; &gt; &quot; &#39;");
  });

  it("leaves plain text unchanged", () => {
    expect(escapeHtml("hello world 123")).toBe("hello world 123");
  });

  it("escapes a value that could break out of an HTML attribute", () => {
    expect(escapeHtml(`" onerror="alert(1)`)).toBe(
      "&quot; onerror=&quot;alert(1)",
    );
  });

  it("returns an empty string for empty input", () => {
    expect(escapeHtml("")).toBe("");
  });
});
