import type { RGBColor } from "d3-color";

interface Circle {
  x: number;
  y: number;
  radius: number;
}

interface Ring {
  x: number;
  y: number;
  radius: number;
}

/** Rings sharing a stroke are drawn in one path. */
interface RingBatch {
  color: string;
  width: number;
  dash: number[];
  rings: Ring[];
}

interface Label {
  x: number;
  y: number;
  text: string;
  size: number;
  family: string;
  color: RGBColor;
}

interface BadgeIcon {
  x: number;
  y: number;
  char: string;
  size: number;
  color: string;
}

export class Painter {
  private circlesByColor: Map<RGBColor, Circle[]> = new Map();
  private bordersByColor: Map<RGBColor, Circle[]> = new Map();
  private ringBatches: Map<string, RingBatch> = new Map();
  private texts: Label[] = [];
  private screenTexts: Label[] = [];
  private badgeIcons: BadgeIcon[] = [];

  private _addCircle(
    x: number,
    y: number,
    radius: number,
    color: RGBColor,
    isBorder = false,
  ): void {
    if (color.opacity <= 0) return;
    const target = isBorder ? this.bordersByColor : this.circlesByColor;
    if (!target.has(color)) target.set(color, []);
    target.get(color)!.push({ x, y, radius });
  }

  private _areSameColor(a: RGBColor, b: RGBColor): boolean {
    return a.r === b.r && a.g === b.g && a.b === b.b && a.opacity === b.opacity;
  }

  circle(
    x: number,
    y: number,
    radius: number,
    fill: RGBColor,
    border: RGBColor,
  ): this {
    this._addCircle(x, y, radius + 0.2, border, true);
    if (!this._areSameColor(border, fill)) {
      this._addCircle(x, y, radius, fill);
    }
    return this;
  }

  /**
   * An unfilled circle outline: the missing-note ring (dashed) and the
   * hover/selection ring (`dash` empty = solid). `width` and `dash` are in
   * the same units as `radius` (graph units on the 2D canvas).
   */
  ring(
    x: number,
    y: number,
    radius: number,
    color: RGBColor,
    width: number,
    dash: readonly number[] = [],
  ): this {
    if (color.opacity <= 0 || width <= 0 || radius <= 0) return this;
    const stroke = color.toString();
    const key = `${stroke}|${width}|${dash.join(",")}`;
    let batch = this.ringBatches.get(key);
    if (!batch) {
      batch = { color: stroke, width, dash: [...dash], rings: [] };
      this.ringBatches.set(key, batch);
    }
    batch.rings.push({ x, y, radius });
    return this;
  }

  text(
    text: string,
    x: number,
    y: number,
    size: number,
    family: string,
    color: RGBColor,
  ): this {
    if (color.opacity > 0) {
      this.texts.push({ x, y, text, size, family, color });
    }
    return this;
  }

  screenText(
    text: string,
    x: number,
    y: number,
    size: number,
    family: string,
    color: RGBColor,
  ): this {
    if (color.opacity > 0) {
      this.screenTexts.push({ x, y, text, size, family, color });
    }
    return this;
  }

  badgeIcon(
    x: number,
    y: number,
    char: string,
    size: number,
    color: string,
  ): this {
    this.badgeIcons.push({ x, y, char, size, color });
    return this;
  }

  paint(ctx: CanvasRenderingContext2D): this {
    // Draw borders first, then fills
    for (const target of [this.bordersByColor, this.circlesByColor]) {
      for (const [color, circles] of target.entries()) {
        ctx.beginPath();
        ctx.fillStyle = color.toString();
        for (const c of circles) {
          ctx.arc(c.x, c.y, c.radius, 0, 2 * Math.PI, false);
        }
        ctx.closePath();
        ctx.fill();
      }
      target.clear();
    }

    // Rings stroke on top of fills (a focus ring hugs its disc).
    if (this.ringBatches.size > 0) {
      ctx.save();
      for (const batch of this.ringBatches.values()) {
        ctx.beginPath();
        ctx.strokeStyle = batch.color;
        ctx.lineWidth = batch.width;
        ctx.setLineDash(batch.dash);
        for (const r of batch.rings) {
          ctx.moveTo(r.x + r.radius, r.y);
          ctx.arc(r.x, r.y, r.radius, 0, 2 * Math.PI, false);
        }
        ctx.stroke();
      }
      ctx.restore();
      this.ringBatches.clear();
    }

    // Draw badge icons
    if (this.badgeIcons.length > 0) {
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const icon of this.badgeIcons) {
        ctx.font = `${icon.size}px codicon`;
        ctx.fillStyle = icon.color;
        ctx.fillText(icon.char, icon.x, icon.y);
      }
      ctx.restore();
      this.badgeIcons = [];
    }

    // Draw labels
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    let font = "";
    for (const label of this.texts) {
      const next = `${label.size}px ${label.family}`;
      if (next !== font) {
        font = next;
        ctx.font = next;
      }
      ctx.fillStyle = label.color.toString();
      ctx.fillText(label.text, label.x, label.y);
    }
    this.texts = [];

    if (this.screenTexts.length > 0) {
      ctx.save();
      const devicePixelRatio = window.devicePixelRatio || 1;
      ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      let screenFont = "";
      for (const label of this.screenTexts) {
        const next = `${label.size}px ${label.family}`;
        if (next !== screenFont) {
          screenFont = next;
          ctx.font = next;
        }
        ctx.fillStyle = label.color.toString();
        ctx.fillText(label.text, label.x, label.y);
      }
      ctx.restore();
      this.screenTexts = [];
    }

    return this;
  }
}
