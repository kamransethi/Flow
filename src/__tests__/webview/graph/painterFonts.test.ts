/** Spec 143 AC9: label fonts are cached; ctx.font is not reassigned per label. */
import { rgb } from "d3-color";
import { Painter } from "../../../webview/graph-panel/foam/lib/painter";

function fontCountingContext() {
  let font = "";
  const assigned: string[] = [];
  const fontAtFillText: string[] = [];
  const noop = () => undefined;
  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 0,
    textAlign: "",
    textBaseline: "",
    get font() {
      return font;
    },
    set font(v: string) {
      assigned.push(v);
      font = v;
    },
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    arc: noop,
    fill: noop,
    stroke: noop,
    setLineDash: noop,
    save: noop,
    restore: noop,
    setTransform: noop,
    fillText: () => fontAtFillText.push(font),
  };
  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    assigned,
    fontAtFillText,
  };
}

describe("Painter label fonts", () => {
  const white = rgb(255, 255, 255);

  it("assigns ctx.font once for many labels sharing a font", () => {
    const { ctx, assigned, fontAtFillText } = fontCountingContext();
    const painter = new Painter();
    for (let i = 0; i < 50; i++) {
      painter.screenText(`n${i}`, i, i, 11, "Sans-Serif", white);
    }
    painter.paint(ctx);
    expect(fontAtFillText).toHaveLength(50);
    expect(new Set(fontAtFillText)).toEqual(new Set(["11px Sans-Serif"]));
    expect(assigned.filter((f) => f === "11px Sans-Serif")).toHaveLength(1);
  });

  it("world-space labels are cached the same way", () => {
    const { ctx, assigned, fontAtFillText } = fontCountingContext();
    const painter = new Painter();
    for (let i = 0; i < 50; i++) {
      painter.text(`n${i}`, i, i, 11, "Sans-Serif", white);
    }
    painter.paint(ctx);
    expect(fontAtFillText).toHaveLength(50);
    expect(assigned.filter((f) => f === "11px Sans-Serif")).toHaveLength(1);
  });

  it("each label is still drawn with its own font when sizes differ", () => {
    const { ctx, fontAtFillText } = fontCountingContext();
    const painter = new Painter();
    painter
      .screenText("a", 0, 0, 11, "Sans-Serif", white)
      .screenText("b", 0, 0, 14, "Sans-Serif", white)
      .screenText("c", 0, 0, 11, "Sans-Serif", white);
    painter.paint(ctx);
    expect([...fontAtFillText].sort()).toEqual([
      "11px Sans-Serif",
      "11px Sans-Serif",
      "14px Sans-Serif",
    ]);
  });

  it("the cache does not leak across paint passes", () => {
    const { ctx, assigned } = fontCountingContext();
    const painter = new Painter();
    for (let pass = 0; pass < 2; pass++) {
      painter.screenText("a", 0, 0, 11, "Sans-Serif", white);
      painter.screenText("b", 0, 0, 11, "Sans-Serif", white);
      painter.paint(ctx);
    }
    expect(assigned.filter((f) => f === "11px Sans-Serif")).toHaveLength(2);
  });
});
