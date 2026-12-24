/** @jest-environment jsdom */
import { sanitizeHtmlToFragment } from "../../../webview/utils/sanitizeHtml";

function sanitize(html: string): HTMLElement {
  const host = document.createElement("div");
  host.replaceChildren(sanitizeHtmlToFragment(html));
  return host;
}

describe("sanitizeHtmlToFragment", () => {
  it("keeps safe formatting markup", () => {
    const host = sanitize("<p><strong>Hi</strong> <em>there</em></p>");
    expect(host.innerHTML).toBe("<p><strong>Hi</strong> <em>there</em></p>");
  });

  it("drops script and style elements with their content", () => {
    const host = sanitize(
      "<p>ok</p><script>window.x = 1</script><style>body{display:none}</style>",
    );
    expect(host.querySelector("script")).toBeNull();
    expect(host.querySelector("style")).toBeNull();
    expect(host.textContent).toBe("ok");
  });

  it("strips event handlers and javascript links", () => {
    const host = sanitize(
      '<img src="x" onerror="alert(1)"><a href="javascript:alert(1)">link</a>',
    );
    expect(host.querySelector("img")).toBeNull();
    expect(host.querySelector("[onerror]")).toBeNull();
    expect(host.querySelector("a")?.getAttribute("href")).toBeNull();
  });

  it("drops svg and iframe payloads", () => {
    const host = sanitize(
      '<svg onload="alert(1)"><circle /></svg><iframe src="https://x.test"></iframe>',
    );
    expect(host.querySelector("svg")).toBeNull();
    expect(host.querySelector("iframe")).toBeNull();
  });
});
