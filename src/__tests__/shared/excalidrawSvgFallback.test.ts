import { renderExcalidrawSvg } from "../../shared/excalidrawSvgFallback";

const base = {
  strokeColor: "#1e1e1e",
  backgroundColor: "transparent",
  strokeWidth: 2,
  strokeStyle: "solid",
  opacity: 100,
  angle: 0,
  isDeleted: false,
};

describe("renderExcalidrawSvg", () => {
  it("renders shapes, text and arrows into a standalone svg", () => {
    const svg = renderExcalidrawSvg({
      elements: [
        {
          ...base,
          id: "r",
          type: "rectangle",
          x: 20,
          y: 40,
          width: 200,
          height: 100,
          backgroundColor: "#ffec99",
        },
        {
          ...base,
          id: "d",
          type: "diamond",
          x: 0,
          y: 0,
          width: 50,
          height: 50,
        },
        {
          ...base,
          id: "e",
          type: "ellipse",
          x: 0,
          y: 0,
          width: 50,
          height: 30,
        },
        {
          ...base,
          id: "t",
          type: "text",
          x: 32,
          y: 60,
          width: 176,
          height: 45,
          text: "A <b>\nline 2",
          fontSize: 18,
          fontFamily: 1,
          textAlign: "center",
          lineHeight: 1.25,
        },
        {
          ...base,
          id: "a",
          type: "arrow",
          x: 220,
          y: 90,
          width: 60,
          height: 0,
          points: [
            [0, 0],
            [60, 0],
          ],
          endArrowhead: "arrow",
        },
      ],
      appState: { viewBackgroundColor: "#ffffff" },
    });
    expect(svg).not.toBeNull();
    expect(svg).toMatch(/^<svg [^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    expect(svg).toContain("<rect");
    expect(svg).toContain("<polygon");
    expect(svg).toContain("<ellipse");
    expect(svg).toContain("<polyline");
    expect(svg).toContain("#ffec99");
    expect(svg).toContain("A &lt;b&gt;");
    expect(svg).toContain("line 2");
  });

  it("renders Nunito text (fontFamily 6) with a Nunito font stack", () => {
    const svg = renderExcalidrawSvg({
      elements: [
        {
          ...base,
          id: "n",
          type: "text",
          x: 0,
          y: 0,
          width: 80,
          height: 25,
          text: "Hello",
          fontSize: 20,
          fontFamily: 6,
          lineHeight: 1.25,
        },
      ],
    });
    expect(svg).toMatch(/font-family="Nunito,/);
  });

  it("skips deleted elements and returns null for an empty drawing", () => {
    expect(
      renderExcalidrawSvg({
        elements: [
          {
            ...base,
            id: "x",
            type: "rectangle",
            x: 0,
            y: 0,
            width: 5,
            height: 5,
            isDeleted: true,
          },
        ],
      }),
    ).toBeNull();
    expect(renderExcalidrawSvg({ elements: [] })).toBeNull();
  });

  it("bounds a leftward arrow by its points, not by x + width", () => {
    // Excalidraw's x/y is the first point; width is the points' extent, which
    // may run left or up of x/y. Counting x + width adds empty space.
    const svg = renderExcalidrawSvg({
      elements: [
        {
          ...base,
          id: "r",
          type: "rectangle",
          x: 0,
          y: 0,
          width: 500,
          height: 100,
        },
        {
          ...base,
          id: "a",
          type: "arrow",
          x: 400,
          y: 50,
          width: 300,
          height: 40,
          points: [
            [0, 0],
            [0, 40],
            [-300, 40],
          ],
        },
      ],
    });
    expect(svg).toMatch(/viewBox="0 0 520 120"/);
  });
});
