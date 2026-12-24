/**
 * Painter.ring (spec 130): the missing-note node is an unfilled, dashed
 * stroke; the focus ring is a solid stroke on top of the node's fill.
 */
import { rgb } from "d3-color";
import { Painter } from "../../../webview/graph-panel/foam/lib/painter";

function recordingContext() {
  const calls: string[] = [];
  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 0,
    font: "",
    textAlign: "",
    textBaseline: "",
    beginPath: () => calls.push("beginPath"),
    closePath: () => calls.push("closePath"),
    moveTo: () => calls.push("moveTo"),
    arc: (x: number, y: number, r: number) => calls.push(`arc ${x},${y},${r}`),
    fill: () => calls.push(`fill ${ctx.fillStyle}`),
    stroke: () => calls.push(`stroke ${ctx.strokeStyle} w${ctx.lineWidth}`),
    setLineDash: (dash: number[]) => calls.push(`dash [${dash.join(",")}]`),
    save: () => calls.push("save"),
    restore: () => calls.push("restore"),
    fillText: () => calls.push("fillText"),
    setTransform: () => undefined,
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

describe("Painter.ring", () => {
  const coral = rgb(242, 139, 130);

  it("strokes a dashed ring without filling it", () => {
    const { ctx, calls } = recordingContext();
    new Painter().ring(10, 20, 5, coral, 1.5, [3, 2]).paint(ctx);
    expect(calls).toContain("dash [3,2]");
    expect(calls).toContain("arc 10,20,5");
    expect(calls).toContain("stroke rgb(242, 139, 130) w1.5");
    expect(calls.some((c) => c.startsWith("fill "))).toBe(false);
  });

  it("draws the solid focus ring after the node's fill", () => {
    const { ctx, calls } = recordingContext();
    const blue = rgb(120, 164, 255);
    new Painter()
      .circle(0, 0, 4, blue, blue)
      .ring(0, 0, 5, rgb(255, 255, 255), 2)
      .paint(ctx);
    const fill = calls.indexOf("fill rgb(120, 164, 255)");
    const stroke = calls.indexOf("stroke rgb(255, 255, 255) w2");
    expect(fill).toBeGreaterThan(-1);
    expect(stroke).toBeGreaterThan(fill);
    expect(calls).toContain("dash []");
  });

  it("batches rings with the same stroke into one path", () => {
    const { ctx, calls } = recordingContext();
    new Painter()
      .ring(0, 0, 3, coral, 1, [3, 2])
      .ring(9, 9, 3, coral, 1, [3, 2])
      .paint(ctx);
    expect(calls.filter((c) => c.startsWith("stroke"))).toHaveLength(1);
    expect(calls.filter((c) => c.startsWith("arc"))).toHaveLength(2);
  });

  it("skips invisible rings", () => {
    const { ctx, calls } = recordingContext();
    new Painter()
      .ring(0, 0, 3, coral.copy({ opacity: 0 }), 1, [3, 2])
      .paint(ctx);
    expect(calls.some((c) => c.startsWith("stroke"))).toBe(false);
  });
});
