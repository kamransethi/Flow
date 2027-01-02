/** Diagram viewer SVG mount (spec 170): active content removed, size read. */
import {
  naturalSize,
  parseSvgMarkup,
  prepareForViewer,
} from "../../../webview/text-diagram-workbench/svgMarkup";

describe("parseSvgMarkup", () => {
  it("returns null when there is no svg", () => {
    expect(parseSvgMarkup("<div>nope</div>")).toBeNull();
  });

  it("removes scripts, handlers and javascript links", () => {
    const svg = parseSvgMarkup(
      `<svg viewBox="0 0 10 10" onload="alert(1)"><script>alert(2)</script>` +
        `<a href="javascript:alert(3)"><rect onclick="x()" width="5" height="5"/></a>` +
        `<foreignObject><div>Label</div></foreignObject><style>.a{fill:red}</style></svg>`,
    );
    expect(svg).not.toBeNull();
    const el = svg as SVGSVGElement;
    expect(el.getAttribute("onload")).toBeNull();
    expect(el.querySelector("script")).toBeNull();
    expect(el.querySelector("a")?.getAttribute("href")).toBeNull();
    expect(el.querySelector("rect")?.getAttribute("onclick")).toBeNull();
    // Mermaid labels and styles survive.
    expect(el.querySelector("foreignObject")?.textContent).toBe("Label");
    expect(el.querySelector("style")).not.toBeNull();
  });
});

describe("naturalSize / prepareForViewer", () => {
  it("prefers the viewBox", () => {
    const svg = parseSvgMarkup(
      `<svg viewBox="0 0 1200 900" width="100%" style="max-width: 1200px"></svg>`,
    ) as SVGSVGElement;
    expect(naturalSize(svg)).toEqual({ width: 1200, height: 900 });
    prepareForViewer(svg);
    expect(svg.style.maxWidth).toBe("");
  });

  it("falls back to width and height, then a default", () => {
    const sized = parseSvgMarkup(
      `<svg width="300" height="200"></svg>`,
    ) as SVGSVGElement;
    expect(prepareForViewer(sized)).toEqual({ width: 300, height: 200 });
    expect(sized.getAttribute("viewBox")).toBe("0 0 300 200");
    const bare = parseSvgMarkup(`<svg></svg>`) as SVGSVGElement;
    expect(naturalSize(bare)).toEqual({ width: 800, height: 600 });
  });
});
