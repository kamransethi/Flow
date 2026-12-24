/** @jest-environment jsdom */
import {
  mountOfkSvg,
  sanitizeOfkSvg,
} from "../../../webview/extensions/ofkSvg";

const DIRTY =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" onload="x()">' +
  "<script>alert(1)</script>" +
  '<rect width="5" height="5" onclick="x()"/>' +
  '<a href="https://evil.example/x"><text>a</text></a>' +
  '<a xlink:href="javascript:alert(1)" xmlns:xlink="http://www.w3.org/1999/xlink"><text>b</text></a>' +
  '<use href="#sym"/>' +
  '<image href="data:image/png;base64,AAAA"/>' +
  "<foreignObject><div>x</div></foreignObject>" +
  "</svg>";

describe("ofkSvg", () => {
  it("removes scripts, on* attributes and external hrefs", () => {
    const svg = sanitizeOfkSvg(DIRTY);
    expect(svg).not.toBeNull();
    const html = svg!.outerHTML;
    expect(html).not.toMatch(/script|onload|onclick|evil|javascript/i);
    expect(html).not.toContain("foreignObject");
    expect(svg!.querySelector("use")?.getAttribute("href")).toBe("#sym");
    expect(svg!.querySelector("image")?.getAttribute("href")).toMatch(/^data:/);
  });

  it("mounts into the target with replaceChildren", () => {
    const target = document.createElement("div");
    target.textContent = "old";
    mountOfkSvg(target, DIRTY);
    expect(target.querySelector("svg")).not.toBeNull();
    expect(target.textContent).not.toContain("old");
  });

  it("leaves the target empty for unparseable or non-svg input", () => {
    const target = document.createElement("div");
    mountOfkSvg(target, "<svg><");
    expect(target.childElementCount).toBe(0);
    mountOfkSvg(target, "<html/>");
    expect(target.childElementCount).toBe(0);
  });
});

describe("ofkSvg allowlist vectors", () => {
  const wrap = (body: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${body}</svg>`;
  const run = (body: string) => sanitizeOfkSvg(wrap(body))!.outerHTML;

  it("drops style elements (@import and url(http))", () => {
    expect(
      run("<style>@import url(http://evil.example/a.css);</style><rect/>"),
    ).not.toMatch(/style|evil/i);
    expect(
      run("<style>rect{fill:url(http://evil.example/x)}</style>"),
    ).not.toMatch(/style|evil/i);
  });

  it("strips style attributes with url( or @import, keeps simple ones", () => {
    expect(run('<rect style="fill:url(http://evil.example/x)"/>')).not.toMatch(
      /style|evil/,
    );
    expect(run("<rect style=\"@import 'x'\"/>")).not.toMatch(/style|import/);
    expect(run('<rect style="fill:red;stroke-width:2"/>')).toContain(
      'style="fill:red;stroke-width:2"',
    );
  });

  it("removes animation elements that target href", () => {
    const html = run(
      '<a id="l"><text>x</text><animate attributeName="href" to="javascript:alert(1)"/><set attributeName="href" to="javascript:1"/><animateTransform/><animateMotion/></a>',
    );
    expect(html).not.toMatch(/animate|<set|javascript/i);
  });

  it("removes data:text/html hrefs, and svg data off <image>", () => {
    expect(run('<image href="data:text/html;base64,AAAA"/>')).not.toContain(
      "data:",
    );
    expect(run('<use href="data:image/svg+xml,%3Csvg/%3E"/>')).not.toContain(
      "data:",
    );
    expect(run('<a href="data:image/svg+xml,%3Csvg/%3E"/>')).not.toContain(
      "data:",
    );
  });

  // Engine icons (aws/lambda, tabler/user) are <image> elements with an SVG
  // data URL. An SVG loaded as an image runs no script and loads nothing
  // external, so it is kept; dropping it left every icon blank in the card.
  it("keeps svg data images (engine icons) on <image>", () => {
    const encoded =
      "data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%2F%3E";
    const svg = sanitizeOfkSvg(
      wrap(
        `<image href="${encoded}"/>` +
          '<image xlink:href="data:image/svg+xml;base64,PHN2Zy8+"/>',
      ),
    )!;
    const images = svg.querySelectorAll("image");
    expect(images[0].getAttribute("href")).toBe(encoded);
    expect(images[1].getAttribute("xlink:href")).toBe(
      "data:image/svg+xml;base64,PHN2Zy8+",
    );
  });

  it("removes external use hrefs and link/script/foreignObject", () => {
    const html = run(
      '<use href="https://evil.example/s.svg#a"/><use xlink:href="//evil.example/s.svg#a"/><link href="x"/><foreignObject/>',
    );
    expect(html).not.toMatch(/evil|<link|foreignObject/);
  });

  it("keeps png data images and local url() references", () => {
    const svg = sanitizeOfkSvg(
      wrap(
        '<image href="data:image/png;base64,AAAA"/><rect fill="url(#g)"/><rect fill="url(http://evil.example/)"/>',
      ),
    )!;
    expect(svg.querySelector("image")?.getAttribute("href")).toMatch(
      /^data:image\/png/,
    );
    const rects = svg.querySelectorAll("rect");
    expect(rects[0].getAttribute("fill")).toBe("url(#g)");
    expect(rects[1].hasAttribute("fill")).toBe(false);
  });
});
